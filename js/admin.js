(() => {
  const comm = new GameComm('admin');
  const $ = id => document.getElementById(id);

  let players = []; // [{id, name, photo, ready, score}]
  let gamePhase = 'lobby'; // lobby, quiz, results
  let currentQuestionIndex = 0;
  let countdownTimer = null;
  let playerAnswers = {}; // {playerId: 'A'|'B'|null}
  let playerFinalAnswers = {}; // locked answers after time-up
  let answersCollected = false;

  // === Player Management ===
  comm.on('player-join', (data) => {
    if (gamePhase !== 'lobby') return;
    if (players.length >= 4) return;
    if (players.find(p => p.id === data.id)) return;

    players.push({
      id: data.id,
      name: data.name,
      photo: data.photo,
      ready: false,
      score: 0
    });
    broadcastLobby();
  });

  comm.on('player-heartbeat', (data) => {
    const existing = players.find(p => p.id === data.id);
    if (!existing && gamePhase === 'lobby' && players.length < 4) {
      players.push({
        id: data.id,
        name: data.name,
        photo: data.photo,
        ready: data.ready || false,
        score: 0
      });
      broadcastLobby();
    }
  });

  comm.on('player-ready', (data) => {
    if (gamePhase !== 'lobby') return;
    const p = players.find(p => p.id === data.id);
    if (p) {
      p.ready = data.ready;
      broadcastLobby();
      checkAllReady();
    }
  });

  function broadcastLobby() {
    comm.send('lobby-update', { players });
    renderLobby();
  }

  function renderLobby() {
    const container = $('lobbyPlayers');
    container.innerHTML = '';

    if (players.length === 0) {
      $('lobbyStatus').textContent = 'プレイヤーの参加を待っています...';
    } else {
      const readyCount = players.filter(p => p.ready).length;
      $('lobbyStatus').textContent = `${players.length}人参加中 / ${readyCount}人がスタート準備完了`;
    }

    for (let i = 0; i < 4; i++) {
      const p = players[i];
      if (p) {
        container.innerHTML += `
          <div class="admin-player-card" style="border-color: ${p.ready ? '#4ecdc4' : '#333'};">
            <img class="avatar" src="${p.photo}" alt="${p.name}">
            <div class="name">${p.name}</div>
            <div class="score" style="color: ${p.ready ? '#4ecdc4' : '#888'};">
              ${p.ready ? '✓ スタート' : '⏳ 待機中'}
            </div>
          </div>`;
      } else {
        container.innerHTML += `
          <div class="admin-player-card" style="border: 2px dashed #333;">
            <div style="color:#444;font-size:0.85rem;padding:20px 0;">空席</div>
          </div>`;
      }
    }

    // Show force start if at least 1 player
    $('btnForceStart').style.display = players.length >= 1 ? 'inline-block' : 'none';
  }

  function checkAllReady() {
    if (players.length === 0) return;
    if (players.every(p => p.ready)) {
      startGame();
    }
  }

  // Force start
  $('btnForceStart').addEventListener('click', () => {
    if (players.length >= 1) startGame();
  });

  // Reset
  $('btnReset').addEventListener('click', () => {
    comm.send('game-reset', {});
    location.reload();
  });

  $('btnNewGame').addEventListener('click', () => {
    comm.send('game-reset', {});
    location.reload();
  });

  // === Game Flow ===
  function startGame() {
    gamePhase = 'quiz';
    currentQuestionIndex = 0;
    players.forEach(p => { p.score = 0; p.ready = false; });

    switchScreen('quiz');
    comm.send('game-start', {});

    setTimeout(() => showQuestion(0), 1500);
  }

  function showQuestion(index) {
    if (index >= QUESTIONS.length) {
      showResults();
      return;
    }

    currentQuestionIndex = index;
    playerAnswers = {};
    playerFinalAnswers = {};
    answersCollected = false;
    const q = QUESTIONS[index];

    // Update admin display
    $('qCounter').textContent = `第${index + 1}問 / ${QUESTIONS.length}`;
    $('qText').textContent = q.question;
    $('qChoiceA').textContent = q.choiceA;
    $('qChoiceB').textContent = q.choiceB;
    $('qCountdown').textContent = '';
    $('qCountdown').className = 'countdown';
    $('answerReveal').innerHTML = '';

    renderQuizPlayers();

    // Broadcast question to players
    comm.send('show-question', {
      index,
      total: QUESTIONS.length,
      question: { question: q.question, choiceA: q.choiceA, choiceB: q.choiceB }
    });

    // Start countdown after 2s reveal
    setTimeout(() => startCountdown(index), 2000);
  }

  function startCountdown(questionIndex) {
    let time = 10;
    $('qCountdown').textContent = time;
    comm.send('countdown', { time });

    countdownTimer = setInterval(() => {
      time--;
      $('qCountdown').textContent = time;
      $('qCountdown').className = 'countdown' + (time <= 3 ? ' urgent' : '');
      comm.send('countdown', { time });

      if (time <= 0) {
        clearInterval(countdownTimer);
        timeUp(questionIndex);
      }
    }, 1000);
  }

  function timeUp(questionIndex) {
    answersCollected = true;
    comm.send('time-up', {});
    $('qCountdown').innerHTML = '<span class="time-up-text">タイムアップ！</span>';

    // Wait a moment for final answers to arrive
    setTimeout(() => showPlayerAnswers(questionIndex), 1500);
  }

  function showPlayerAnswers(questionIndex) {
    const q = QUESTIONS[questionIndex];

    // Merge any final answers
    Object.entries(playerFinalAnswers).forEach(([id, ans]) => {
      if (ans !== undefined) playerAnswers[id] = ans;
    });

    // Build answer display
    const answerData = players.map(p => {
      const answer = playerAnswers[p.id] || null;
      let answerText = '未回答';
      if (answer === 'A') answerText = q.choiceA;
      else if (answer === 'B') answerText = q.choiceB;
      return { ...p, answer, answerText };
    });

    comm.send('show-answers', { playerAnswers: answerData });

    let html = '<div class="answer-result fade-in"><h3 style="margin-bottom:12px;">回答結果</h3><div class="player-answers">';
    answerData.forEach(p => {
      html += `
        <div class="player-answer-card" id="answer-${p.id}">
          <img class="mini-avatar" src="${p.photo}" alt="${p.name}">
          <div class="answer-info">
            <div class="player-name">${p.name}</div>
            <div class="player-choice">${p.answer ? p.answer + ': ' + p.answerText : '未回答'}</div>
          </div>
        </div>`;
    });
    html += '</div></div>';
    $('answerReveal').innerHTML = html;

    // Reveal correct answer after 2s
    setTimeout(() => revealCorrect(questionIndex, answerData), 2500);
  }

  function revealCorrect(questionIndex, answerData) {
    const q = QUESTIONS[questionIndex];
    const correctAnswer = q.answer;
    const correctText = correctAnswer === 'A' ? q.choiceA : q.choiceB;

    // Highlight correct choice
    const choiceCards = $('questionDisplay').querySelectorAll('.choice-card');
    if (correctAnswer === 'A') {
      choiceCards[0].classList.add('correct');
      choiceCards[0].style.borderColor = '#4ecdc4';
      choiceCards[0].style.background = 'rgba(78,205,196,0.3)';
    } else {
      choiceCards[1].classList.add('correct');
      choiceCards[1].style.borderColor = '#4ecdc4';
      choiceCards[1].style.background = 'rgba(78,205,196,0.3)';
    }

    // Mark player answers
    answerData.forEach(p => {
      const card = document.getElementById('answer-' + p.id);
      if (!card) return;
      if (p.answer === correctAnswer) {
        card.classList.add('correct-answer');
        // Update score
        const player = players.find(pl => pl.id === p.id);
        if (player) player.score++;
      } else {
        card.classList.add('wrong-answer');
      }
    });

    // Show correct banner
    const correctPlayers = answerData.filter(p => p.answer === correctAnswer);
    let bannerHtml = `<div class="correct-banner fade-in">正解: ${correctAnswer} (${correctText})</div>`;
    if (correctPlayers.length > 0) {
      bannerHtml += `<p style="color:#4ecdc4;font-size:0.9rem;">🎉 ${correctPlayers.map(p => p.name).join('、')} が正解！</p>`;
    } else {
      bannerHtml += `<p style="color:#ff6b6b;font-size:0.9rem;">全員不正解...</p>`;
    }

    $('answerReveal').innerHTML += bannerHtml;

    // Update player score display
    renderQuizPlayers();

    // Broadcast correct answer to players
    comm.send('show-correct', { answer: correctAnswer, correctText });

    // Next question after 4s
    setTimeout(() => {
      comm.send('next-question-soon', {});
      setTimeout(() => {
        // Reset choice card styles
        choiceCards.forEach(c => {
          c.classList.remove('correct');
          c.style.borderColor = '';
          c.style.background = '';
        });
        showQuestion(questionIndex + 1);
      }, 1000);
    }, 4000);
  }

  // === Live answer tracking ===
  comm.on('player-answer', (data) => {
    if (answersCollected) return;
    playerAnswers[data.id] = data.answer;
    renderQuizPlayers();
  });

  comm.on('player-final-answer', (data) => {
    playerFinalAnswers[data.id] = data.answer;
  });

  function renderQuizPlayers() {
    const container = $('quizPlayers');
    container.innerHTML = '';
    players.forEach(p => {
      const hasAnswered = playerAnswers[p.id] !== undefined;
      container.innerHTML += `
        <div class="admin-player-card ${hasAnswered ? 'answered' : ''}">
          <img class="avatar" src="${p.photo}" alt="${p.name}">
          <div class="name">${p.name}</div>
          <div class="score">${p.score}pt</div>
        </div>`;
    });
  }

  // === Results ===
  function showResults() {
    gamePhase = 'results';
    switchScreen('results');

    const ranking = [...players].sort((a, b) => b.score - a.score);

    const container = $('adminRanking');
    container.innerHTML = '';
    ranking.forEach((p, i) => {
      container.innerHTML += `
        <div class="ranking-item">
          <div class="rank-number">${i + 1}</div>
          <img class="rank-avatar" src="${p.photo}" alt="${p.name}">
          <div class="rank-info">
            <div class="rank-name">${p.name}</div>
            <div class="rank-score">${p.score}問正解 / ${QUESTIONS.length}</div>
          </div>
          <div class="rank-points">${p.score}pt</div>
        </div>`;
    });

    comm.send('show-results', { ranking, total: QUESTIONS.length });
  }

  // === Screen Management ===
  function switchScreen(name) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const screen = $('screen-' + name);
    if (screen) screen.classList.add('active');
  }

  // === Initial render ===
  renderLobby();
})();
