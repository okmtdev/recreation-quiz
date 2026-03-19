(() => {
  const comm = new GameComm('player');
  const playerId = 'player_' + Math.random().toString(36).substr(2, 9);
  let myData = { id: playerId, name: '', photo: '', ready: false, score: 0 };
  let currentPhase = 'register'; // register, waiting, quiz, results
  let currentAnswer = null;
  let answerLocked = false;
  let tiltEnabled = false;
  let useDeviceOrientation = false;
  let currentTilt = null; // 'left' or 'right'

  // DOM Elements
  const $ = id => document.getElementById(id);

  // === Registration ===
  $('photoInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      // Resize image to keep data small
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const size = 150;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const min = Math.min(img.width, img.height);
        const sx = (img.width - min) / 2;
        const sy = (img.height - min) / 2;
        ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size);
        myData.photo = canvas.toDataURL('image/jpeg', 0.6);
        $('photoPreview').src = myData.photo;
        $('photoPreview').style.display = 'block';
        $('photoPlaceholder').style.display = 'none';
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });

  $('btnRegister').addEventListener('click', () => {
    const name = $('username').value.trim();
    if (!name) {
      $('registerError').textContent = 'ユーザー名を入力してください';
      return;
    }
    if (!myData.photo) {
      $('registerError').textContent = '写真を選択してください';
      return;
    }
    myData.name = name;
    comm.send('player-join', myData);
    switchScreen('waiting');
    initTilt();
  });

  // === Screen Management ===
  function switchScreen(name) {
    currentPhase = name;
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const screen = $('screen-' + name);
    if (screen) screen.classList.add('active');

    // Manage tilt overlays
    $('tiltWaiting').classList.remove('active');
    $('tiltQuiz').classList.remove('active');
    $('quizOverlay').classList.remove('active');

    if (name === 'waiting') {
      $('tiltWaiting').classList.add('active');
      tiltEnabled = true;
    } else if (name === 'quiz') {
      // Quiz overlay will be managed by question flow
    } else {
      tiltEnabled = false;
    }
  }

  // === Device Orientation (tilt detection) ===
  function initTilt() {
    // Try DeviceOrientation API
    if (window.DeviceOrientationEvent) {
      // iOS 13+ requires permission
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        DeviceOrientationEvent.requestPermission().then(state => {
          if (state === 'granted') {
            useDeviceOrientation = true;
            window.addEventListener('deviceorientation', handleOrientation);
          }
        }).catch(() => {});
      } else {
        // Check if device actually sends events
        let orientationReceived = false;
        const testHandler = (e) => {
          if (e.gamma !== null) {
            orientationReceived = true;
            useDeviceOrientation = true;
          }
          window.removeEventListener('deviceorientation', testHandler);
          if (useDeviceOrientation) {
            window.addEventListener('deviceorientation', handleOrientation);
          }
        };
        window.addEventListener('deviceorientation', testHandler);
        // If no event after 1s, fallback to tap
        setTimeout(() => {
          if (!orientationReceived) {
            window.removeEventListener('deviceorientation', testHandler);
          }
        }, 1000);
      }
    }

    // Always enable tap as fallback
    setupTapControls();
  }

  function handleOrientation(e) {
    if (!tiltEnabled) return;
    const gamma = e.gamma; // -90 to 90, left/right tilt
    const threshold = 20;

    if (gamma < -threshold) {
      setTilt('left');
    } else if (gamma > threshold) {
      setTilt('right');
    }
  }

  function setTilt(direction) {
    if (currentTilt === direction) return;
    currentTilt = direction;

    if (currentPhase === 'waiting') {
      handleWaitingTilt(direction);
    } else if (currentPhase === 'quiz' && !answerLocked) {
      handleQuizTilt(direction);
    }
  }

  function setupTapControls() {
    // Waiting room taps
    $('tiltWaitLeft').addEventListener('click', () => {
      if (currentPhase === 'waiting') {
        currentTilt = 'left';
        handleWaitingTilt('left');
      }
    });
    $('tiltWaitRight').addEventListener('click', () => {
      if (currentPhase === 'waiting') {
        currentTilt = 'right';
        handleWaitingTilt('right');
      }
    });

    // Quiz taps
    $('tiltQuizLeft').addEventListener('click', () => {
      if (currentPhase === 'quiz' && !answerLocked) {
        currentTilt = 'left';
        handleQuizTilt('left');
      }
    });
    $('tiltQuizRight').addEventListener('click', () => {
      if (currentPhase === 'quiz' && !answerLocked) {
        currentTilt = 'right';
        handleQuizTilt('right');
      }
    });
  }

  // === Waiting Room ===
  function handleWaitingTilt(direction) {
    const ready = direction === 'right';
    myData.ready = ready;
    comm.send('player-ready', { id: playerId, ready });

    // Visual feedback
    $('tiltWaitLeft').classList.toggle('selected', direction === 'left');
    $('tiltWaitRight').classList.toggle('selected', direction === 'right');
  }

  // Update waiting room display
  comm.on('lobby-update', (data) => {
    const players = data.players || [];
    const grid = $('waitingPlayers');
    grid.innerHTML = '';
    for (let i = 0; i < 4; i++) {
      const p = players[i];
      if (p) {
        const isMe = p.id === playerId;
        grid.innerHTML += `
          <div class="player-slot occupied ${p.ready ? 'ready' : ''}">
            <img class="avatar" src="${p.photo}" alt="${p.name}">
            <div class="name">${p.name}${isMe ? ' (自分)' : ''}</div>
            <div class="status ${p.ready ? 'ready-text' : ''}">${p.ready ? 'スタート！' : '待機中...'}</div>
          </div>`;
      } else {
        grid.innerHTML += `
          <div class="player-slot empty">
            <div class="placeholder-text">空きスロット</div>
          </div>`;
      }
    }
  });

  // === Quiz Phase ===
  comm.on('game-start', () => {
    switchScreen('quiz');
  });

  comm.on('show-question', (data) => {
    currentAnswer = null;
    answerLocked = false;
    tiltEnabled = true;
    currentTilt = null;

    // Show quiz overlay
    $('quizOverlay').classList.add('active');
    $('tiltQuiz').classList.add('active');

    const q = data.question;
    $('playerQCounter').textContent = `第${data.index + 1}問 / ${data.total}`;
    $('playerQText').textContent = q.question;
    $('playerChoiceA').textContent = q.choiceA;
    $('playerChoiceB').textContent = q.choiceB;
    $('playerCountdown').textContent = '';
    $('playerSelectedMsg').textContent = '';
    $('playerResultMsg').textContent = '';
    $('playerResultMsg').className = 'player-result-msg';

    $('tiltQuizLeftIcon').textContent = 'A';
    $('tiltQuizLeftText').textContent = q.choiceA;
    $('tiltQuizRightIcon').textContent = 'B';
    $('tiltQuizRightText').textContent = q.choiceB;

    $('tiltQuizLeft').classList.remove('selected');
    $('tiltQuizRight').classList.remove('selected');
  });

  comm.on('countdown', (data) => {
    $('playerCountdown').textContent = data.time;
    $('playerCountdown').className = 'player-countdown' + (data.time <= 3 ? ' urgent' : '');
  });

  function handleQuizTilt(direction) {
    if (answerLocked) return;
    currentAnswer = direction === 'left' ? 'A' : 'B';

    $('tiltQuizLeft').classList.toggle('selected', direction === 'left');
    $('tiltQuizRight').classList.toggle('selected', direction === 'right');

    const choiceText = direction === 'left' ? $('playerChoiceA').textContent : $('playerChoiceB').textContent;
    $('playerSelectedMsg').textContent = `${currentAnswer}: ${choiceText} を選択中`;

    comm.send('player-answer', { id: playerId, answer: currentAnswer });
  }

  comm.on('time-up', () => {
    answerLocked = true;
    tiltEnabled = false;
    $('tiltQuiz').classList.remove('active');
    $('playerCountdown').innerHTML = '<span class="time-up-text">タイムアップ！</span>';

    // Send final answer
    comm.send('player-final-answer', { id: playerId, answer: currentAnswer });
  });

  comm.on('show-answers', (data) => {
    // data.playerAnswers = [{id, name, photo, answer, answerText}]
    // Show nothing special on player side, they see their own answer
    if (currentAnswer) {
      const choiceText = currentAnswer === 'A' ? $('playerChoiceA').textContent : $('playerChoiceB').textContent;
      $('playerSelectedMsg').textContent = `あなたの回答: ${currentAnswer} (${choiceText})`;
    } else {
      $('playerSelectedMsg').textContent = '未回答';
    }
  });

  comm.on('show-correct', (data) => {
    const isCorrect = currentAnswer === data.answer;
    if (currentAnswer) {
      $('playerResultMsg').textContent = isCorrect ? '正解！🎉' : '不正解...😢';
      $('playerResultMsg').className = 'player-result-msg ' + (isCorrect ? 'correct' : 'wrong');
    } else {
      $('playerResultMsg').textContent = '未回答';
      $('playerResultMsg').className = 'player-result-msg wrong';
    }

    // Score popup
    showScorePopup(isCorrect);
  });

  comm.on('next-question-soon', () => {
    // Briefly hide overlay before next question
    setTimeout(() => {
      $('quizOverlay').classList.remove('active');
    }, 500);
  });

  comm.on('show-results', (data) => {
    $('quizOverlay').classList.remove('active');
    $('tiltQuiz').classList.remove('active');
    switchScreen('results');

    const ranking = data.ranking || [];
    const container = $('playerRanking');
    container.innerHTML = '';
    ranking.forEach((p, i) => {
      const isMe = p.id === playerId;
      container.innerHTML += `
        <div class="ranking-item" style="${isMe ? 'box-shadow: 0 0 20px rgba(255,165,0,0.3);' : ''}">
          <div class="rank-number">${i + 1}</div>
          <img class="rank-avatar" src="${p.photo}" alt="${p.name}">
          <div class="rank-info">
            <div class="rank-name">${p.name}${isMe ? ' (自分)' : ''}</div>
            <div class="rank-score">${p.score}問正解 / ${data.total}</div>
          </div>
          <div class="rank-points">${p.score}pt</div>
        </div>`;
    });
  });

  // Admin requested reset
  comm.on('game-reset', () => {
    location.reload();
  });

  function showScorePopup(isCorrect) {
    const popup = document.createElement('div');
    popup.className = 'score-popup ' + (isCorrect ? 'correct' : 'wrong');
    popup.textContent = isCorrect ? '+1' : '✕';
    document.body.appendChild(popup);
    setTimeout(() => popup.remove(), 1500);
  }

  // Heartbeat: keep admin aware of this player
  setInterval(() => {
    if (currentPhase !== 'register') {
      comm.send('player-heartbeat', myData);
    }
  }, 2000);
})();
