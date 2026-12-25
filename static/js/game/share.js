async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      // Fall through to execCommand fallback.
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-1000px';
  (document.querySelector('dialog[open]') || document.body).appendChild(textarea);
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (_) {
    ok = false;
  }
  textarea.remove();
  return ok;
}

function loadArtwork(src) {
  const image = new Image();
  image.src = src;
  return image.decode().then(() => image);
}

// Prepare the file before a tap so native sharing still has a user gesture.
async function makeInvite() {
  const [art, logo, qr] = await Promise.all([
    loadArtwork('/art/invite.jpg'),
    loadArtwork('/art/title-mobile.webp'),
    loadArtwork('/invite/' + code + '.png'),
    document.fonts.load('76px Lilita'),
    document.fonts.load('1000 42px Nunito'),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  const sea = ctx.createLinearGradient(0, 567, 0, 1080);
  sea.addColorStop(0, '#136aa1');
  sea.addColorStop(1, '#03183c');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, 1080, 1080);
  ctx.drawImage(art, 0, 0, 1080, 567);
  ctx.fillStyle = '#ffdc68';
  ctx.fillRect(0, 565, 1080, 8);
  ctx.drawImage(logo, 94, 565, 460, 230);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'white';
  ctx.font = '1000 46px Nunito, sans-serif';
  ctx.fillText('JOIN MY TABLE', 324, 848);
  ctx.fillStyle = '#ffdf74';
  ctx.font = '132px Lilita, sans-serif';
  ctx.fillText(code.toUpperCase(), 324, 994, 560);
  ctx.fillRect(657, 609, 376, 376);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qr, 665, 617, 360, 360);
  ctx.fillStyle = 'white';
  ctx.font = '1000 35px Nunito, sans-serif';
  ctx.fillText('SCAN TO PLAY', 845, 1037);

  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .92));
  if (!blob) throw new Error('Cannot create invite');
  return new File([blob], 'Yaniv-' + code.toUpperCase() + '.jpg', { type: blob.type });
}

function bindSharing() {
  const inviteLink = document.getElementById('invite-link');
  const cardButton = document.getElementById('share-card');
  const art = document.getElementById('invite-art');
  const hint = document.getElementById('invite-hint');
  const url = location.origin + '/game/' + code;
  const label = navigator.share ? 'Share link' : 'Copy link';

  for (const button of [$shareBtn, inviteLink]) {
    button.textContent = label;
    button.onclick = async () => {
      if (navigator.share) {
        try {
          // A standalone URL lets Messages build a tappable preview.
          await navigator.share({ url });
          return;
        } catch (error) {
          if (error.name === 'AbortError') return;
        }
      }
      const copied = await copyTextToClipboard(url);
      button.textContent = copied ? 'Copied!' : 'Copy failed';
      setTimeout(() => { button.textContent = label; }, 2200);
    };
  }

  document.getElementById('open-invite').onclick = async () => {
    if (art.src) return;
    try {
      const file = await makeInvite();
      const data = { files: [file] };
      const canShare = navigator.share && navigator.canShare?.(data);
      art.src = URL.createObjectURL(file);
      art.alt = 'Scan to join Yaniv room ' + code.toUpperCase();
      art.hidden = false;
      hint.textContent = 'Scan the code or send a link to join.';
      cardButton.disabled = false;
      cardButton.textContent = canShare ? 'Share card' : 'Save card';
      cardButton.onclick = async () => {
        if (canShare) {
          try {
            await navigator.share(data);
            return;
          } catch (error) {
            if (error.name === 'AbortError') return;
          }
        }
        const link = document.createElement('a');
        link.href = art.src;
        link.download = file.name;
        link.click();
      };
    } catch {
      hint.textContent = 'Card unavailable. Send the room link instead.';
    }
  };
}
