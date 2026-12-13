const errorBox = document.getElementById('error');
const showError = (message) => { errorBox.textContent = message; errorBox.hidden = false; };

async function signIn(token) {
  const res = await fetch('/auth/link', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Coffee': '1' }, body: JSON.stringify({ token }),
  });
  if (res.ok) return location.replace('/app.html');
  showError((await res.json().catch(() => ({}))).error || 'Sign in failed.');
}

const tokenFrom = (text) => (text.match(/login=([\w-]+)/)?.[1] ?? text.trim());

document.getElementById('paste').addEventListener('submit', (event) => {
  event.preventDefault();
  const value = document.getElementById('link').value;
  if (value.trim()) signIn(tokenFrom(value));
});

async function boot() {
  if (location.hash.startsWith('#login=')) {
    const token = tokenFrom(location.hash);
    history.replaceState(null, '', location.pathname); // keep the token out of history
    return signIn(token);
  }
  const status = await fetch('/auth/status').then((r) => r.json());
  if (status.loggedIn) return location.replace('/app.html');
  if (status.invite) { const a = document.getElementById('invite'); a.href = status.invite; a.hidden = false; }
}
window.addEventListener('hashchange', boot);
boot().catch(() => showError('Could not reach the server.'));
