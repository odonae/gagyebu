// 설치형 앱에만 들어가는 부분: 오프라인 실행, 설치 안내, 마이크 버튼
{
  const $ = (i) => document.getElementById(i);
  if ('serviceWorker' in navigator) {
    const sw = navigator.serviceWorker, had = !!sw.controller;
    sw.register('sw.js').then((reg) => {
      const check = () => reg.update().catch(() => {});
      check();
      document.addEventListener('visibilitychange', () => document.hidden || check());
    }).catch(() => {});
    // 쓰던 중에 화면이 바뀌지 않도록, 새 버전은 사람이 눌렀을 때 적용한다
    sw.addEventListener('controllerchange', () => {
      if (!had || $('newver')) return;
      const b = document.createElement('button');
      b.type = 'button'; b.id = 'newver'; b.className = 'main'; b.textContent = '새 버전이 있습니다. 눌러서 적용';
      b.onclick = () => location.reload();
      document.querySelector('main').prepend(b);
    });
  }
  navigator.storage?.persist?.().catch(() => {});

  // 설치 안내
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!installed) {
    const box = document.createElement('div');
    box.id = 'install';
    box.innerHTML = '<p></p><button type="button" class="main" hidden>설치하기</button>';
    const [p, b] = box.children;
    p.textContent = ios
      ? '먼저 홈 화면에 설치한 뒤 기록하세요. Safari의 공유 버튼을 누르고 "홈 화면에 추가"를 고르면 됩니다. 설치 전에 쓴 기록은 앱으로 옮겨지지 않습니다.'
      : '홈 화면에 설치하면 앱처럼 열 수 있습니다. 브라우저 메뉴에서 "앱 설치" 또는 "홈 화면에 추가"를 고르세요.';
    document.querySelector('main').prepend(box);
    let ask;
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; p.textContent = '홈 화면에 설치하면 앱처럼 열 수 있습니다.'; b.hidden = false; });
    b.onclick = () => { ask?.prompt(); ask = null; b.hidden = true; };
    addEventListener('appinstalled', () => box.remove());
  }

  // 마이크: 들은 말을 입력칸에 넣고, 저장은 사람이 확인하고 누른다
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR) {
    // 말하기 버튼 하나를 만든다. put은 들은 말을 받을 때마다, done은 다 들었을 때 부른다.
    const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg><span></span>';
    window.gagyebuMic = (label, put, done) => {
      const mic = document.createElement('button'), msg = document.createElement('p');
      mic.type = 'button'; mic.className = 'mic'; mic.innerHTML = ICON;
      msg.className = 'mmsg'; msg.setAttribute('role', 'status'); msg.hidden = true;
      const say = (s) => { msg.textContent = s; msg.hidden = !s; };
      let rec = null;
      const show = (on) => { mic.setAttribute('aria-pressed', on); mic.lastChild.textContent = on ? '듣고 있습니다. 누르면 끝' : label; };
      const useKeyboard = '음성 인식을 쓸 수 없습니다. 입력칸을 누르고 키보드의 마이크를 써 주세요.';
      const WHY = {
        'not-allowed': '마이크 사용이 막혀 있습니다. 휴대폰 설정에서 허용하거나 키보드의 마이크를 써 주세요.',
        'no-speech': '말소리를 듣지 못했습니다. 다시 눌러 말해 주세요.',
        network: '음성 인식에는 인터넷이 필요합니다. 지금은 글자로 입력해 주세요.',
        aborted: '',
      };
      show(false);
      mic.onclick = () => {
        if (rec) { rec.stop(); return; }
        const r = new SR();
        let heard = false, failed = false;
        r.lang = 'ko-KR'; r.interimResults = true; r.continuous = false;
        r.onresult = (e) => { if (rec !== r) return; heard = true; put([...e.results].map((x) => x[0].transcript).join(' ').trim()); };
        r.onerror = (e) => { failed = true; say(WHY[e.error] ?? useKeyboard); };
        r.onend = () => { if (rec !== r) return; rec = null; show(false); if (heard) { say(''); done(); } else if (!failed) say(WHY['no-speech']); };
        try { r.start(); rec = r; say(''); show(true); } catch { say(useKeyboard); }
      };
      const quit = () => { if (rec) { const r = rec; rec = null; show(false); r.abort(); } };
      document.addEventListener('visibilitychange', () => document.hidden && quit());
      return { mic, msg, quit };
    };
    const main = gagyebuMic('눌러서 말하기', (t) => { $('text').value = t; $('text').dispatchEvent(new Event('input', { bubbles: true })); }, () => $('add').focus());
    main.mic.id = 'mic'; main.msg.id = 'mmsg';
    $('say').after(main.mic, main.msg);
    document.querySelector('#help .hint').hidden = true;
    // 듣는 중에 저장하면 듣기를 끝낸다
    $('say').addEventListener('submit', main.quit, true);
  }
}
