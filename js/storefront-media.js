function control(label, icon) {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.title = label;
    button.innerHTML = '<i class="fa-solid ' + icon + '" aria-hidden="true"></i>';
    return button;
}

function setControl(button, label, icon) {
    button.title = label;
    button.setAttribute('aria-label', label);
    button.firstElementChild.className = 'fa-solid ' + icon;
}

function timeLabel(seconds) {
    const value = Number.isFinite(seconds) ? Math.floor(seconds) : 0;
    return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
}

export function videoPlayer(source, poster, title) {
    const frame = document.createElement('div');
    frame.className = 'store-player';
    const video = document.createElement('video');
    video.setAttribute('aria-label', title);
    video.src = source;
    video.poster = poster;
    video.playsInline = true;
    video.preload = 'none';

    const overlay = control('Play video', 'fa-play');
    overlay.className = 'store-player-start';
    const toolbar = document.createElement('div');
    toolbar.className = 'store-player-controls';
    const playback = control('Play video', 'fa-play');
    const sound = control('Mute', 'fa-volume-high');
    const fullscreen = control('Fullscreen', 'fa-expand');
    fullscreen.hidden = !document.fullscreenEnabled;
    const seek = document.createElement('input');
    seek.type = 'range';
    seek.min = '0';
    seek.max = '0';
    seek.step = '0.1';
    seek.disabled = true;
    seek.setAttribute('aria-label', 'Video progress');
    const time = document.createElement('span');
    const status = document.createElement('p');
    status.className = 'store-player-status';
    status.setAttribute('role', 'status');
    status.hidden = true;

    function updatePlayback() {
        const stopped = video.paused || video.ended;
        overlay.hidden = !stopped;
        frame.classList.toggle('is-playing', !stopped);
        setControl(playback, stopped ? 'Play video' : 'Pause video', stopped ? 'fa-play' : 'fa-pause');
    }

    function updateTime() {
        const duration = Number.isFinite(video.duration) ? video.duration : 0;
        seek.max = String(duration);
        seek.disabled = duration === 0;
        seek.value = String(video.currentTime);
        time.textContent = timeLabel(video.currentTime) + ' / ' + timeLabel(duration);
    }

    function togglePlayback() {
        if (!video.paused) {
            video.pause();
            return;
        }
        status.hidden = true;
        video.play().catch(() => {
            status.textContent = 'Video could not be played. Please try again.';
            status.hidden = false;
        });
    }

    overlay.addEventListener('click', togglePlayback);
    playback.addEventListener('click', togglePlayback);
    video.addEventListener('click', togglePlayback);
    video.addEventListener('play', () => {
        document.querySelectorAll('.store-player video').forEach(other => {
            if (other !== video && !other.paused) other.pause();
        });
        if (document.activeElement === overlay) playback.focus({ preventScroll: true });
        updatePlayback();
    });
    for (const type of ['pause', 'ended']) video.addEventListener(type, updatePlayback);
    for (const type of ['timeupdate', 'durationchange']) video.addEventListener(type, updateTime);
    seek.addEventListener('input', () => { video.currentTime = Number(seek.value); });
    sound.addEventListener('click', () => {
        video.muted = !video.muted;
        setControl(sound, video.muted ? 'Unmute' : 'Mute', video.muted ? 'fa-volume-xmark' : 'fa-volume-high');
    });
    fullscreen.addEventListener('click', async () => {
        try {
            if (document.fullscreenElement === frame) await document.exitFullscreen();
            else await frame.requestFullscreen();
        } catch {
            status.textContent = 'Fullscreen is unavailable in this browser.';
            status.hidden = false;
        }
    });
    frame.addEventListener('fullscreenchange', () => {
        const full = document.fullscreenElement === frame;
        setControl(fullscreen, full ? 'Exit fullscreen' : 'Fullscreen', full ? 'fa-compress' : 'fa-expand');
    });
    toolbar.append(playback, time, seek, sound, fullscreen);
    frame.append(video, overlay, toolbar, status);
    updateTime();
    return frame;
}

export function productVideoControl(container, product, detail = false) {
    const play = control('Play product video: ' + product.title, 'fa-play');
    play.className = detail ? 'store-detail-play' : 'store-product-play';
    if (detail) play.append('Video');
    play.addEventListener('click', () => {
        const player = videoPlayer(product.video, product.image, product.title);
        const close = control('Close video', 'fa-xmark');
        close.className = 'store-inline-close';
        const video = player.querySelector('video');
        function dismiss() {
            video.pause();
            player.remove();
            play.hidden = false;
            play.focus({ preventScroll: true });
        }
        close.addEventListener('click', dismiss);
        player.addEventListener('keydown', event => {
            if (event.key === 'Escape') dismiss();
        });
        player.append(close);
        play.hidden = true;
        container.append(player);
        close.focus({ preventScroll: true });
        player.querySelector('.store-player-start').click();
    });
    return play;
}
