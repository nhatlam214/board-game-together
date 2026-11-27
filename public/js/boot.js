/* Start the app (kept apart so a startup error shows a readable message). */
window.addEventListener('error', function (e) { try { var t = document.getElementById('toasts'); if (t) { var d = document.createElement('div'); d.className = 'toast'; d.textContent = 'Lỗi: ' + (e.message || e); t.appendChild(d); } } catch (x) { /* ignore */ } });
try { TT.ui.boot(); } catch (e) { document.body.insertAdjacentHTML('beforeend', '<p style="position:fixed;top:40%;width:100%;text-align:center;color:#fff">Không khởi động được trò chơi: ' + String(e.message).replace(/</g, '&lt;') + '</p>'); throw e; }
