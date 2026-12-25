// Common controls and short, gesture-activated game sound effects.
const ui = (() => {
  let audio;
  let soundOn = localStorage.getItem('yanivSound') !== 'off';
  const soundButton = document.getElementById('sound');
  const motion = document.getElementById('reduce-motion');

  function updateSound() {
    soundButton.setAttribute('aria-pressed', String(soundOn));
    soundButton.querySelector('use').setAttribute('href', '/art/icons.svg#' + (soundOn ? 'sound' : 'mute'));
  }

  function effect(kind) {
    if (!soundOn || !audio || audio.state !== 'running') return;
    const start = audio.currentTime;
    const volume = audio.createGain();
    let source;
    const duration = ({ win: 0.47, loss: 0.25, deal: 0.14 })[kind] || 0.09;
    if (kind === 'deal') {
      const noise = audio.createBuffer(1, audio.sampleRate * duration, audio.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 1; i < data.length; i++) data[i] = data[i - 1] * 0.82 + Math.random() - 0.5;
      source = audio.createBufferSource();
      source.buffer = noise;
    } else {
      source = audio.createOscillator();
      const pitch = { tap: 610, select: 420, win: 780, loss: 360 }[kind];
      const target = { tap: 260, loss: 108 }[kind] || pitch * 1.7;
      source.frequency.setValueAtTime(pitch, start);
      source.frequency.exponentialRampToValueAtTime(target, start + duration * 0.6);
    }
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(0.075, start + 0.008);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(volume).connect(audio.destination);
    source.start();
    source.stop(start + duration);
  }

  updateSound();
  soundButton.onclick = () => {
    soundOn = !soundOn;
    localStorage.setItem('yanivSound', soundOn ? 'on' : 'off');
    updateSound();
  };
  motion.checked = localStorage.getItem('yanivMotion') === 'reduced';
  document.documentElement.classList.toggle('reduce-motion', motion.checked);
  motion.onchange = () => {
    localStorage.setItem('yanivMotion', motion.checked ? 'reduced' : 'full');
    document.documentElement.classList.toggle('reduce-motion', motion.checked);
  };

  function reducedMotion() {
    return motion.checked || matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function unlockSound() {
    if (!window.AudioContext) return;
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
  }

  document.addEventListener('pointerdown', unlockSound);
  document.addEventListener('keydown', unlockSound);
  document.addEventListener('click', e => {
    const button = e.target.closest('button, a, label');
    if (!button) return;
    if (button.dataset.open) document.getElementById(button.dataset.open).showModal();
    if (button.hasAttribute('data-close')) button.closest('dialog').close();
    if (!button.matches('.card, .deck-choice')) effect('tap');
  });
  return { effect, reducedMotion };
})();
