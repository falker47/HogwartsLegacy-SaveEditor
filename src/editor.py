"""
Editor process module for Hogwarts Legacy Save Editor.
Handles the WebView-based save editor in a separate process.
"""

import base64
import hashlib
import os
import subprocess
import tempfile
import threading
import webbrowser
from pathlib import Path
from typing import Callable, Optional
from .guide_videos import GUIDE_VIDEO_IDS
from .save_paths import require_loose_save_path
from .save_io import write_new_verified


def get_editor_bridge_js(app_dir: str) -> str:
    """
    Load the editor bridge JavaScript from the assets folder.
    Falls back to inline JS if file not found.
    
    Args:
        app_dir: Application directory to find assets folder.
    """
    try:
        js_path = Path(app_dir) / "assets" / "editor_bridge.js"
        if js_path.exists():
            return js_path.read_text(encoding='utf-8')
    except Exception as e:
        print(f"Warning: Could not load editor_bridge.js: {e}")
    
    # Keep the fallback behavior identical to assets/editor_bridge.js.
    return """
    /**
     * Editor Bridge Script
     * Handles auto-loading save files and intercepting downloads for pywebview integration.
     */

    (function () {
        'use strict';

        /**
         * Attempt to auto-load the file from the Python backend.
         */
        async function tryLoadFile() {
            if (typeof pywebview === 'undefined') {
                setTimeout(tryLoadFile, 500);
                return;
            }

            try {
                const b64 = await pywebview.api.get_file_data();
                const fileName = await pywebview.api.get_file_name();
                if (!b64) return;

                const binary = atob(b64);
                const bytes = new Uint8Array(binary.length);
                for (let i = 0; i < binary.length; i++) {
                    bytes[i] = binary.charCodeAt(i);
                }

                const file = new File([bytes], fileName, { type: 'application/octet-stream' });
                const input = document.querySelector('input[type="file"]');
                if (input) {
                    const dt = new DataTransfer();
                    dt.items.add(file);
                    input.files = dt.files;
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                }
            } catch (e) {
                console.error('Auto-load failed:', e);
            }
        }

        /**
         * Create and show an overlay with a message.
         * @param {string} html - HTML content for the overlay
         * @returns {HTMLElement} The overlay element
         */
        function createOverlay(html) {
            const overlay = document.createElement('div');
            overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.9);display:flex;align-items:center;justify-content:center;z-index:99999;';
            overlay.innerHTML = html;
            document.body.appendChild(overlay);
            return overlay;
        }

        /**
         * Show a success message overlay.
         * @param {HTMLElement} overlay - The overlay element to update
         */
        function showSuccess(overlay) {
            overlay.innerHTML = '<div style="text-align:center;color:#4CAF50;font-size:28px;">✅ Save Updated!<br><small style="font-size:16px;">Closing...</small></div>';
        }

        /**
         * Show an error message overlay.
         * @param {HTMLElement} overlay - The overlay element to update
         * @param {string} message - Error message to display
         */
        function showError(overlay, message) {
            overlay.textContent = 'Error: ' + message;
            overlay.style.color = '#f44336';
            overlay.style.whiteSpace = 'pre-wrap';
        }

        function readBlob(blob) {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result.split(',')[1]);
                reader.onerror = () => reject(reader.error || new Error('Could not read download'));
                reader.onabort = () => reject(new Error('Download read cancelled'));
                reader.readAsDataURL(blob);
            });
        }

        /**
         * Intercept download link clicks to save via Python backend.
         */
        function interceptDownloads() {
            document.addEventListener('click', async function (e) {
                const target = e.target.closest('a');
                if (!target || !target.hasAttribute('download')) {
                    return;
                }

                e.preventDefault();
                e.stopPropagation();

                const overlay = createOverlay(
                    '<div style="text-align:center;color:white;font-size:28px;">💾 Saving...<br><small style="font-size:16px;">Please wait</small></div>'
                );

                // Explicit contract with saveFilePage.vue and fileHandler.vue.
                // Both payload types use application/octet-stream; unknown names fail closed.
                const fileName = target.getAttribute('download');
                const isDatabase = fileName === 'sqldb1.sqlite' || fileName === 'sqldb2.sqlite';
                const isSave = fileName === 'hlsave.sav' || fileName === 'hlcustomsave.sav';
                const href = target.href;
                try {
                    if (!isDatabase && !isSave) {
                        throw new Error('Unsupported download');
                    }
                    if (!href || !href.startsWith('blob:')) {
                        throw new Error('Invalid download link');
                    }
                    const response = await fetch(href);
                    const blob = await response.blob();
                    const b64 = await readBlob(blob);
                    const result = isDatabase
                        ? await pywebview.api.export_database(b64, fileName)
                        : await pywebview.api.save_edited_file(b64);

                    if (isDatabase && result.cancelled) {
                        overlay.remove();
                    } else if (!result.success) {
                        throw new Error(result.error || 'Download failed');
                    } else if (isDatabase) {
                        overlay.textContent = 'Database exported: ' + fileName;
                        overlay.style.color = '#4CAF50';
                        setTimeout(() => overlay.remove(), 1500);
                    } else {
                        showSuccess(overlay);
                        setTimeout(async () => {
                            await pywebview.api.close_window();
                        }, 1500);
                    }
                } catch (err) {
                    showError(overlay, err.message);
                    setTimeout(() => overlay.remove(), 3000);
                }

                return false;
            }, true);
        }

        // Initialize after DOM is ready
        setTimeout(tryLoadFile, 1000);
        setTimeout(interceptDownloads, 2000);
    })();
    """


class EditorApi:
    """
    Python API exposed to JavaScript in the WebView editor.
    Handles file loading, saving, and window management.
    """

    def __init__(
        self,
        file_path: str,
        file_name: str,
        original_save: str,
        hlsaves_path: str,
        app_dir: str,
        status_callback: Optional[Callable[[str, str], None]] = None,
        original_snapshot: Optional[str] = None
    ):
        self.file_path = file_path
        self.file_name = file_name
        self.original_save = original_save
        self.hlsaves_path = hlsaves_path
        self.app_dir = app_dir
        self.status_callback = status_callback
        self._window = None
        self._save_lock = threading.Lock()
        try:
            self._source_digest = hashlib.sha256(Path(original_snapshot or original_save).read_bytes()).digest()
        except OSError:
            self._source_digest = None

    def set_window(self, window) -> None:
        """Set the WebView window reference for closing."""
        self._window = window

    def _write_status(self, status: str, message: str = "") -> None:
        """Report status via callback if available."""
        if self.status_callback:
            try:
                self.status_callback(status, message)
            except Exception as exc:
                print(f'Could not report editor status: {exc}')

    def get_file_data(self) -> Optional[str]:
        """
        Read the decompressed save file and return as base64.
        Called from JavaScript to load the file into the editor.
        """
        try:
            with open(self.file_path, 'rb') as f:
                return base64.b64encode(f.read()).decode('utf-8')
        except (IOError, OSError) as e:
            print(f"Error reading file: {e}")
            return None

    def get_file_name(self) -> str:
        """Return the filename for the editor."""
        return self.file_name

    def export_database(self, b64_data: str, file_name: str) -> dict:
        """Export raw SQLite bytes to a new file, without any save status or write-back.

        Refuse existing destinations (including links) so saves and backups cannot
        be overwritten, even if the native dialog permits selecting them.
        """
        try:
            if file_name not in ("sqldb1.sqlite", "sqldb2.sqlite"):
                raise ValueError("Unsupported database download")
            if not isinstance(b64_data, str):
                raise ValueError("Invalid database payload")
            binary = base64.b64decode(b64_data, validate=True)
            if not binary.startswith(b"SQLite format 3\x00"):
                raise ValueError("Invalid SQLite database payload")
            if self._window is None:
                raise RuntimeError("Editor window is not available")

            # SAVE_DIALOG is supported by the project's pywebview >=4,<6 range.
            import webview
            selection = self._window.create_file_dialog(
                webview.SAVE_DIALOG, save_filename=file_name,
                file_types=("SQLite database (*.sqlite)",)
            )
            if not selection:
                return {"success": False, "cancelled": True}
            # WinForms returns a string; other backends return a sequence.
            destination = Path(selection if isinstance(selection, str) else selection[0])
            require_loose_save_path(destination)
            protected = (Path(self.original_save), Path(self.file_path))
            if destination.resolve() in (path.resolve() for path in protected):
                raise ValueError("Choose a new SQLite file, not the loaded save")
            if destination.suffix.lower() != ".sqlite":
                raise ValueError("Choose a filename ending in .sqlite")

            write_new_verified(destination, binary)
            return {"success": True}
        except Exception as e:
            # Dialog/backend, decoding and I/O failures stay local to this export.
            return {"success": False, "error": str(e)}

    def save_edited_file(self, b64_data: str) -> dict:
        """Allow only one publication transaction per WebView editor session."""
        if not self._save_lock.acquire(blocking=False):
            return {'success': False, 'error': 'A save is already in progress'}
        try:
            return self._save_edited_file(b64_data)
        finally:
            self._save_lock.release()

    def _save_edited_file(self, b64_data: str) -> dict:
        """
        Save the edited file and recompress to original save location.
        Called from JavaScript when user clicks Download.
        
        Args:
            b64_data: Base64-encoded edited file data.
            
        Returns:
            Dictionary with 'success' boolean and optional 'error' message.
        """
        published = False
        expected_digest = self._source_digest
        try:
            original = Path(self.original_save)
            require_loose_save_path(original)
            require_loose_save_path(Path(self.file_path))
            if not isinstance(b64_data, str):
                raise ValueError('Invalid save payload')
            binary = base64.b64decode(b64_data, validate=True)
            if not binary.startswith(b'GVAS') or len(binary) <= 4:
                raise ValueError('Invalid decompressed save payload')
            if expected_digest is None or hashlib.sha256(original.read_bytes()).digest() != expected_digest:
                raise ValueError('Original save changed or is unavailable; reopen it before saving')

            # Keep the converter away from the original. Same-filesystem replace is
            # the only publication step, after an exact decompression round trip.
            with tempfile.TemporaryDirectory(prefix='.hl-edit-', dir=original.parent) as work:
                edited_path = Path(work) / 'input.edited'
                candidate = Path(work) / 'candidate.sav'
                verified = Path(work) / 'verified.decomp'
                write_new_verified(edited_path, binary)
                for mode, source, target in (('-c', edited_path, candidate), ('-d', candidate, verified)):
                    result = subprocess.run(
                        [self.hlsaves_path, mode, str(source), str(target)],
                        capture_output=True, text=True, cwd=self.app_dir
                    )
                    if result.returncode != 0:
                        raise ValueError(result.stderr or 'Save conversion failed')
                    if not target.is_file() or target.stat().st_size == 0:
                        raise ValueError('Converter output is missing or empty')
                if verified.read_bytes() != binary:
                    raise ValueError('Recompressed save failed exact round-trip verification')
                with candidate.open('r+b') as output:
                    os.fsync(output.fileno())
                candidate_digest = hashlib.sha256(candidate.read_bytes()).digest()
                require_loose_save_path(original)
                if hashlib.sha256(original.read_bytes()).digest() != expected_digest:
                    raise ValueError('Original save changed during conversion; reopen it before saving')
                os.replace(candidate, original)
                published = True
                self._source_digest = candidate_digest

            self._write_status("success", "Save updated successfully!")
            return {"success": True}

        except (ValueError, IOError, OSError, subprocess.SubprocessError) as e:
            if published:
                warning = f'Save updated, but temporary cleanup failed: {e}'
                self._write_status('success', warning)
                return {'success': True, 'warning': warning}
            self._write_status("error", str(e))
            return {"success": False, "error": str(e)}

    def open_guide_video(self, video_id: str, seconds) -> bool:
        """Open a Legilimens guide video at a timestamp in the default browser.

        Only catalog video ids and a whole number of seconds are accepted; the URL
        is built here, so the page cannot open arbitrary addresses.
        """
        if video_id not in GUIDE_VIDEO_IDS or isinstance(seconds, bool) or not isinstance(seconds, int) \
                or not 0 <= seconds <= 36000:
            return False
        return webbrowser.open(f"https://www.youtube.com/watch?v={video_id}&t={seconds}s")

    def close_window(self) -> None:
        """Close the editor window."""
        if self._window:
            self._window.destroy()


def launch_editor_process(
    html_path: str,
    file_path: str,
    file_name: str,
    original_save: str,
    hlsaves_path: str,
    app_dir: str,
    status_file: str,
    screen_width: int,
    screen_height: int,
    original_snapshot: Optional[str] = None
) -> None:
    """
    Launch the WebView editor in a separate process.
    
    This function is designed to be called via multiprocessing.Process.
    It handles its own imports to avoid serialization issues.
    
    Args:
        html_path: Path to the HLSGE.html editor file.
        file_path: Path to the decompressed save file.
        file_name: Name of the save file.
        original_save: Path to the original .sav file.
        hlsaves_path: Path to hlsaves.exe.
        app_dir: Application directory for subprocess working directory.
        status_file: Path to status file for IPC.
        screen_width: Screen width for window positioning.
        screen_height: Screen height for window positioning.
        original_snapshot: Pinned compressed source copy used for change detection.
    """

    def write_status(status: str, message: str = "") -> None:
        """Write status to file for main process to read."""
        try:
            with open(status_file, 'w') as f:
                f.write(f"{status}|{message}")
        except IOError as e:
            print(f"Failed to write status: {e}")

    try:
        import webview

        # Create API with status callback
        api = EditorApi(
            file_path, file_name, original_save,
            hlsaves_path, app_dir, write_status, original_snapshot
        )

        # Position on right side (55% of screen)
        manager_width = int(screen_width * 0.45)
        editor_width = screen_width - manager_width
        editor_height = screen_height - 50  # Leave taskbar space
        editor_x = manager_width
        editor_y = 0

        # Use file:// URI to force direct file loading
        file_uri = Path(html_path).as_uri()

        window = webview.create_window(
            'Hogwarts Legacy Save Editor',
            file_uri,
            width=editor_width, height=editor_height,
            x=editor_x, y=editor_y,
            js_api=api
        )
        api.set_window(window)

        def on_loaded():
            js = get_editor_bridge_js(app_dir)
            window.evaluate_js(js)

        write_status("editing", "Editor opened")
        webview.start(on_loaded)

    except ImportError as e:
        write_status("error", f"WebView not available: {e}")
    except Exception as e:
        write_status("error", str(e))
