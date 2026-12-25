const pid = getYanivPid();
const quick = document.getElementById('quick-play');
const settings = document.querySelector('#settings form');
const create = document.querySelector('#create form');
const resume = document.getElementById('resume');
const homeError = document.getElementById('home-error');

function updateName(name) {
  document.getElementById('player-name').textContent = name || 'Guest';
  document.querySelectorAll('input[name="player"]').forEach(input => { input.value = name; });
}

updateName(localStorage.getItem('yanivName') || '');
settings.elements.count.value = localStorage.getItem('yanivCount') || '2';
settings.elements.level.value = localStorage.getItem('yanivLevel') || 'easy';
settings.onchange = () => {
  localStorage.setItem('yanivCount', settings.elements.count.value);
  localStorage.setItem('yanivLevel', settings.elements.level.value);
};
create.onchange = () => {
  document.getElementById('ai-level').classList.toggle('hidden', create.elements.count.value === '0');
};

async function api(path, body) {
  const response = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pid, ...body }),
  });
  const data = await response.json();
  if (data.error && data.error !== 'Select a player to continue') throw new Error(data.error);
  return data;
}

async function enterRoom(mode, form, button, error) {
  error.textContent = '';
  const name = mode === 'quick' ? localStorage.getItem('yanivName') || 'Guest' : form.elements.player.value.trim();
  if (!name) {
    error.textContent = 'Enter your name to continue.';
    return;
  }
  if (mode === 'profile') {
    localStorage.setItem('yanivName', name);
    updateName(name);
    form.closest('dialog').close();
    return;
  }

  button.disabled = true;
  const label = button.lastChild.textContent;
  button.lastChild.textContent = 'Connecting…';
  try {
    let code;
    if (mode === 'join') {
      code = form.elements.room.value.trim().toLowerCase();
      if (!/^[a-z]{5}$/.test(code)) throw new Error('Enter a five-letter room code.');
      await api('join', { name, code });
    } else {
      const room = await api('create', {
        name,
        aiCount: Number(form.elements.count.value),
        aiDifficulty: form.elements.level.value,
      });
      code = room.code;
      if (mode === 'quick') await api('start', { code });
    }
    if (mode !== 'quick') localStorage.setItem('yanivName', name);
    location.assign('/game/' + code);
  } catch (err) {
    error.textContent = err instanceof TypeError ? 'Connection lost. Please try again.' : err.message;
  } finally {
    button.disabled = false;
    button.lastChild.textContent = label;
  }
}

quick.onclick = () => enterRoom('quick', settings, quick, homeError);
document.querySelectorAll('dialog:not(#settings) form').forEach(form => {
  form.onsubmit = event => {
    event.preventDefault();
    enterRoom(form.closest('dialog').id, form, form.querySelector('button'), form.querySelector('.error-msg'));
  };
  form.closest('dialog').onclose = () => { form.querySelector('.error-msg').textContent = ''; };
});

document.querySelectorAll('.hud button, .menu-actions button').forEach(button => { button.disabled = false; });

window.addEventListener('pageshow', async event => {
  if (event.persisted) document.querySelector('dialog[open]')?.close();
  resume.classList.add('hidden');
  const code = localStorage.getItem('yanivRoom');
  if (!code) return;
  try {
    const response = await fetch('/api/room/' + encodeURIComponent(code) + '?pid=' + encodeURIComponent(pid));
    const room = await response.json();
    if (room.status !== 'playing' || !room.members.some(m => m.pid === pid)) {
      localStorage.removeItem('yanivRoom');
      return;
    }
    resume.textContent = 'Resume · ' + room.code.toUpperCase();
    resume.href = '/game/' + room.code;
    resume.classList.remove('hidden');
  } catch {
    // Starting a new game is still available after a transient network failure.
  }
});
