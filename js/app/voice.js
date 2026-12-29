// The voice of the teacher: Azure neural voices, the voices of the device, or Claude, in that order of preference.

let vId = '';
let vTom = 1;
try {
  vId = localStorage.voz || '';
  vTom = +localStorage.tom || 1;
} catch {}
const NV = self.claude?.local?.voices; // voices of the Android app
const azureVoiceOn = () => AZ?.on && (!vId || vId.startsWith('az:')); // with Azure on, the automatic voice is the most human one

// Options for the Azure voice, from the settings.
const azureVoiceOptions = (rate) => ({ rate, pitch: vTom, voice: vId.slice(3) || 'Ava:hd' });
const claudeVoice = () => (tts && !NV && vId.startsWith('claude:') ? { voice: vId.slice(7) } : {});

// Applies the chosen voice and pitch to a browser utterance.
const browserVoice = (u) => {
  u.pitch = vTom;
  const v = speechSynthesis.getVoices().find((v) => v.voiceURI === vId);
  if (v) {
    u.voice = v;
    u.lang = v.lang;
  }
};

/** Neither Android nor the browser tells the gender of a voice, so it comes from the names of known voices. */
const voiceGender = (n) => {
  const g = /-x-([a-z]{3})\b/i.exec(n)?.[1].toLowerCase();
  const m = /SMT([fm])\d/i.exec(n)?.[1].toLowerCase();
  if (g)
    return /^(iob|iog|sfg|tpc|tpf|gba|gbc|gbg|fis|aua|auc|afh)$/.test(g)
      ? 'f'
      : /^(iol|iom|tpd|gbb|gbd|rjs|aub|aud)$/.test(g)
        ? 'm'
        : '';
  if (m) return m;
  return /\b(female|google us english|zira|aria|jenny|ana|michelle|emma|ava|hazel|susan|heather|libby|sonia|maisie|natasha|catherine|samantha|victoria|allison|karen|moira|tessa|serena|kate|fiona|nicky)\b/i.test(
    n,
  )
    ? 'f'
    : /\b(male|david|mark|guy|christopher|eric|roger|steffan|brian|andrew|george|james|ryan|thomas|william|alex|fred|tom|daniel|oliver|arthur|aaron|rishi|lee|gordon)\b/i.test(
          n,
        )
      ? 'm'
      : '';
};
const PAIS = {
  US: 'Estados Unidos',
  GB: 'Reino Unido',
  AU: 'Austrália',
  IN: 'Índia',
  CA: 'Canadá',
  IE: 'Irlanda',
  ZA: 'África do Sul',
  NG: 'Nigéria',
  NZ: 'Nova Zelândia',
};

/** Voices to choose from: Azure first, then the ones of the device or of Claude. */
function voiceList() {
  const h = AZ?.on
    ? Object.entries(AZ.voice.people)
        .flatMap(([n, g]) =>
          [
            [n + ':hd', ' · mais humana'],
            [n, ''],
          ].map(([v, x]) => ({ id: 'az:' + v, nome: n + ' · ' + (g === 'f' ? 'feminina' : 'masculina') + x })),
        )
        .sort((a, b) => b.id.endsWith(':hd') - a.id.endsWith(':hd'))
    : [];
  return [...h, ...deviceVoices()];
}
function deviceVoices() {
  if (tts && !NV)
    return ['buttery', 'airy', 'glassy', 'rounded'].map((v, i) => ({ id: 'claude:' + v, nome: 'Voz ' + (i + 1) }));
  const l = NV
    ? NV.list().map((v) => ({ id: v.id, n: v.id, p: v.country }))
    : self.speechSynthesis
      ? speechSynthesis
          .getVoices()
          .filter((v) => /^en/i.test(v.lang))
          .map((v) => ({ id: v.voiceURI, n: v.name, p: (v.lang.split(/[-_]/)[1] || '').toUpperCase() }))
      : [];
  const c = {};
  return l
    .map((v) => ({ ...v, g: voiceGender(v.n) }))
    .sort(
      (a, b) =>
        (b.p === 'US') - (a.p === 'US') ||
        a.p.localeCompare(b.p) ||
        (('fm'.indexOf(a.g || '?') + 3) % 3) - (('fm'.indexOf(b.g || '?') + 3) % 3) ||
        a.n.localeCompare(b.n),
    )
    .map((v) => {
      const k = v.p + v.g;
      c[k] = (c[k] || 0) + 1;
      return {
        id: v.id,
        nome:
          ({ f: 'Feminina ', m: 'Masculina ' }[v.g] || 'Voz ') +
          c[k] +
          (PAIS[v.p] ? ' · ' + PAIS[v.p] : '') +
          (NV ? '' : ' · ' + v.n.replace(/ - English.*| \(.*\)/, '')),
      };
    });
}

/** Draws the voice box in the settings. */
function drawVoices() {
  $('vlb').hidden = !LIVE?.ready();
  if (LIVE) {
    const c = {};
    $('vliv').innerHTML = Object.entries(LIVE.voices)
      .map(([n, g]) => {
        c[g] = (c[g] || 0) + 1;
        return `<option value="${n}">${g === 'f' ? 'Feminina' : 'Masculina'} ${c[g]} · ${n}</option>`;
      })
      .join('');
    $('vliv').value = liveVoice();
  }
  const l = voiceList();
  const cl = !!tts && !NV;
  $('vbox').hidden = !l.length && !NV && !self.speechSynthesis;
  $('vtl').hidden = cl || (azureVoiceOn() && azureVoiceOptions().voice.endsWith(':hd'));
  $('vsel').innerHTML =
    '<option value="">' +
    (cl ? 'A da sua conta' : AZ?.on ? 'Automática (Ava, mais humana)' : 'Padrão do aparelho') +
    '</option>' +
    l.map((v) => `<option value="${esc(v.id)}">${esc(v.nome)}</option>`).join('');
  $('vsel').value = l.some((v) => v.id === vId) ? vId : '';
  $('vtom').value = String(vTom);
  $('vnote').textContent = AZ?.on
    ? 'Ava, Emma, Andrew e Brian são vozes neurais do Azure e precisam de internet. As outras são do próprio aparelho.'
    : AZ && !cl
      ? 'Para vozes bem mais humanas, ligue o Azure logo abaixo. Estas são as do próprio aparelho.'
      : cl
        ? 'São as vozes do Claude.'
        : NV
          ? l.length
            ? 'São as vozes de inglês instaladas neste celular.'
            : 'Este celular só ofereceu a voz padrão. Para ter outras, baixe vozes de inglês nas configurações de conversão de texto em voz do Android.'
          : 'São as vozes de inglês deste navegador.';
}
const LIVE = self.claude?.local?.live;
// The chosen voice of the live call. Each service has its own voices, so each one has its own choice.
const liveVoice = () => {
  const names = Object.keys(LIVE.voices);
  try {
    const saved = localStorage['vozLive.' + LIVE.provider];
    if (names.includes(saved)) return saved;
  } catch {
    /* no storage */
  }
  return names[0];
};
$('vliv').onchange = () => keep('vozLive.' + LIVE.provider, $('vliv').value);
const voiceChanged = () => {
  vId = $('vsel').value;
  vTom = +$('vtom').value || 1;
  keep('voz', vId);
  keep('tom', vTom);
  NV?.set(vId, vTom);
  drawVoices();
  previewVoice();
};
const previewVoice = () => {
  hush();
  speak('Hello! I am your English teacher. Shall we start?');
};
$('vsel').onchange = $('vtom').onchange = voiceChanged;
$('vplay').onclick = previewVoice;
NV?.set(vId, vTom);
self.onVoices = () => {
  if (view === 'ajustes') drawVoices();
};
self.speechSynthesis?.addEventListener?.('voiceschanged', self.onVoices);

/* ---------- speaking ---------- */
let azAviso = 0;
const azureVoiceFailed = (e) => {
  if (Date.now() - azAviso > 6e4)
    say(
      (e?.code === 'azure_key'
        ? 'O Azure recusou a chave.'
        : e?.code === 'azure_quota'
          ? 'O limite grátis de voz do Azure pode ter acabado.'
          : 'A voz do Azure não respondeu.') + ' Usando a voz do aparelho.',
    );
  azAviso = Date.now();
};

/** Speaks English with the best voice available, and falls back when one fails. */
async function speak(t, rate = 1) {
  if (azureVoiceOn()) {
    try {
      await AZ.voice.speak(t, azureVoiceOptions(rate));
      return;
    } catch (e) {
      azureVoiceFailed(e);
    }
  }
  if (tts) {
    try {
      await tts.speak(t, { rate, language: 'en', ...claudeVoice() });
      return;
    } catch (e) {
      if (!['not_granted', 'unavailable', 'upstream_error'].includes(e.code)) {
        if (e.code === 'rate_limited') say('Muitos áudios seguidos. Espere um pouco.');
        return;
      }
    }
  }
  if (self.speechSynthesis) {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t);
    u.lang = 'en-US';
    u.rate = rate;
    browserVoice(u);
    await new Promise((r) => {
      speak.u = u;
      u.onend = u.onerror = r;
      speechSynthesis.speak(u);
    });
  } else say('Este navegador não tem voz em inglês.');
}
let au = null;
let auEnd = null;
const stopClip = () => {
  if (au) {
    au.pause();
    au = null;
  }
  auEnd?.();
  auEnd = null;
};
let reading = 0;
let vez = 0;

// Stops every sound the app is making.
const hush = () => {
  vez++;
  if (falando) {
    falando = false;
    drawCall();
  }
  stopClip();
  reading = 0;
  circle(-1);
  try {
    tts?.stop();
  } catch {}
  AZ?.voice.stop();
  self.speechSynthesis?.cancel();
};
