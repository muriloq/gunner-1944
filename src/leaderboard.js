const LOCAL_SCORE_KEY = 'b17-gunner-scores';

class Leaderboard {
  constructor(language) {
    this.language=language;
    const staticBuild=typeof STATIC_HOST!=='undefined' && STATIC_HOST;
    this.hosted=!staticBuild && ['http:','https:'].includes(location.protocol);
    this.dialog=$('score-board');
    this.form=$('score-form');
    this.name=$('player-name');
    this.keyboard=$('score-keyboard');
    this.rows=[];
    this.dialogStatus='';
    this.saveStatus='';
    this.result=null;
    this.sessionScores=false;

    for (const button of document.querySelectorAll('[data-score-board]')) button.onclick=()=>this.open();
    this.form.onsubmit=event=>{ event.preventDefault(); this.save(); };
    $('score-keyboard-toggle').onclick=()=>this.showKeyboard(this.keyboard.hidden);
    for (const value of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -⌫') {
      const button=document.createElement('button');
      button.className='action-small';
      button.type='button';
      button.textContent=value===' '?'␣':value;
      button.onclick=()=>this.enterKey(value);
      if (value===' ') button.dataset.scoreLabel='keyboardSpace';
      if (value==='⌫') button.dataset.scoreLabel='keyboardDelete';
      this.keyboard.append(button);
    }
  }

  get isOpen() { return this.dialog.open; }

  showKeyboard(show) {
    this.keyboard.hidden=!show;
    $('score-keyboard-toggle').setAttribute('aria-expanded',String(show));
  }

  enterKey(value) {
    const input=this.name;
    if (value==='⌫') {
      const last=[...input.value].at(-1);
      if (last) input.value=input.value.slice(0,-last.length);
    } else if (input.value.length+value.length<=input.maxLength) input.value+=value;
  }

  prepare(result) {
    this.result=result;
    this.form.hidden=!result;
    this.saveStatus='';
    $('score-submit').disabled=false;
    this.showKeyboard(false);
    this.render();
  }

  async request(options) {
    const response=await fetch('./api/scores',options);
    if (!response.ok) throw new Error('Score request failed');
    const {scores}=await response.json();
    if (!Array.isArray(scores)) throw new Error('Invalid leaderboard');
    return scores;
  }

  localScores() {
    if (this.sessionScores) return this.rows;
    try {
      const scores=JSON.parse(localStorage.getItem(LOCAL_SCORE_KEY));
      if (scores===null) return [];
      if (Array.isArray(scores)) {
        return scores.filter(row=>row && typeof row.name==='string' && row.name.length>0 &&
          Number.isSafeInteger(row.score) && Number.isSafeInteger(row.wave) && row.wave>0);
      }
    } catch { /* Use the current board when storage is unavailable. */ }
    return this.rows;
  }

  saveLocal(result) {
    const rows=this.localScores().slice();
    const key=result.name.toLowerCase();
    const previous=rows.findIndex(row=>row.name.toLowerCase()===key);
    if (previous===-1 || result.score>rows[previous].score ||
        (result.score===rows[previous].score && result.wave>rows[previous].wave)) {
      if (previous!==-1) rows.splice(previous,1);
      rows.push(result);
    }
    const best=rows.sort((a,b)=>b.score-a.score || b.wave-a.wave).slice(0,10);
    try {
      localStorage.setItem(LOCAL_SCORE_KEY,JSON.stringify(best));
      this.sessionScores=false;
    } catch {
      this.sessionScores=true;
    }
    return best;
  }

  async open() {
    if (this.isOpen) return;
    this.dialog.showModal();
    if (!this.hosted) this.rows=this.localScores();
    this.dialogStatus=this.hosted?'scoreLoading':this.rows.length?'':'scoreEmpty';
    this.render();
    if (!this.hosted) return;
    try {
      this.rows=await this.request();
      this.dialogStatus=this.rows.length?'':'scoreEmpty';
    } catch {
      this.dialogStatus='scoreError';
    }
    this.render();
  }

  async save() {
    const result=this.result, name=this.name.value.trim().replace(/\s+/g,' ').normalize('NFC');
    if (!result || $('score-submit').disabled) return;
    if (!name) {
      this.name.value='';
      this.name.reportValidity();
      return;
    }
    $('score-submit').disabled=true;
    this.saveStatus='scoreSaving';
    this.render();
    try {
      const entry={...result,name};
      this.rows=this.hosted?await this.request({method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(entry)}):this.saveLocal(entry);
      this.dialogStatus='';
      if (this.result===result) this.saveStatus=this.sessionScores?'scoreSavedSession':'scoreSaved';
    } catch {
      if (this.result===result) {
        this.saveStatus='scoreError';
        $('score-submit').disabled=false;
      }
    }
    this.render();
  }

  render() {
    const language=this.language(), labels=UI[language], format=new Intl.NumberFormat(language);
    const rows=this.rows.map(({name,score,wave},index)=>{
      const row=document.createElement('tr');
      for (const value of [index+1,name,format.format(score),format.format(wave)]) row.insertCell().textContent=value;
      return row;
    });
    $('score-rows').replaceChildren(...rows);
    $('score-board-status').textContent=labels[this.dialogStatus] ?? '';
    $('score-board-notice').textContent=labels[this.hosted?'scoreCasual':this.sessionScores?'scoreSession':'scoreLocal'];
    $('score-save-status').textContent=labels[this.saveStatus] ?? '';
    for (const button of this.keyboard.querySelectorAll('[data-score-label]')) {
      button.setAttribute('aria-label',labels[button.dataset.scoreLabel]);
    }
  }
}
