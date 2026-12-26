/* GraceVoice · John ESV Pronunciation Engine
 * Three-tier mainland-China-ready speech evaluation:
 * 1) Microsoft Azure AI Speech Pronunciation Assessment REST API (direct CORS in China, phoneme-level IPA scoring)
 * 2) Zero-config Browser Web Speech API + Phoneme-aware Needleman-Wunsch alignment & Chinese coaching diagnosis (Edge & iOS Safari direct in China)
 * 3) 100% Local Web Audio 16kHz WAV recording + acoustic rhythm/pause analysis + A/B playback fallback
 */
(function (global) {
  'use strict';

  const FUNCTION_WORDS = new Set([
    'a', 'an', 'the', 'and', 'or', 'but', 'nor', 'for', 'so', 'yet',
    'in', 'on', 'at', 'to', 'of', 'by', 'as', 'up', 'if', 'into', 'from', 'with', 'than',
    'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being',
    'has', 'have', 'had', 'do', 'does', 'did', 'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might',
    'i', 'me', 'my', 'he', 'him', 'his', 'she', 'her', 'it', 'its', 'we', 'us', 'our', 'you', 'your', 'they', 'them', 'their',
    'that', 'this', 'who', 'whom', 'whose', 'which'
  ]);

  const HOMOPHONE_GROUPS = [
    ['son', 'sun'],
    ['to', 'too', 'two'],
    ['for', 'four'],
    ['one', 'won'],
    ['know', 'no'],
    ['knew', 'new'],
    ['hear', 'here'],
    ['see', 'sea'],
    ['made', 'maid'],
    ['peace', 'piece'],
    ['way', 'weigh'],
    ['eye', 'i'],
    ['our', 'hour'],
    ['their', 'there', "they're"],
    ['by', 'buy'],
    ['right', 'write'],
    ['die', 'dye'],
    ['whole', 'hole'],
    ['not', 'knot'],
    ['in', 'inn'],
    ['him', 'hymn'],
    ['bread', 'bred'],
    ['meet', 'meat'],
    ['week', 'weak'],
    ['through', 'threw'],
    ['be', 'bee'],
    ['wait', 'weight'],
    ['wood', 'would'],
    ['heal', 'heel'],
    ['bare', 'bear'],
    ['so', 'sow', 'sew'],
    ['some', 'sum'],
    ['prophet', 'profit'],
    ['lord', 'laud'],
    ['sent', 'cent', 'scent'],
    ['seen', 'scene'],
    ['night', 'knight'],
    ['pour', 'poor', 'pore'],
    ['pray', 'prey'],
    ['praise', 'prays'],
    ['plain', 'plane'],
    ['none', 'nun'],
    ['great', 'grate'],
    ['soul', 'sole'],
    ['reign', 'rain'],
    ['born', 'borne'],
    ['holy', 'wholly'],
    ['higher', 'hire'],
    ['read', 'red'],
    ['led', 'lead'],
    ['past', 'passed'],
    ['heard', 'herd'],
    ['sight', 'site'],
    ['die', 'dye'],
    ['son', 'sun'],
    ['god', 'guard'] // only near, wait remove guard from exact homophones!
  ].map((g) => g.filter((w) => w !== 'guard'));

  const HOMOPHONE_MAP = {};
  HOMOPHONE_GROUPS.forEach((group, idx) => {
    group.forEach((w) => { HOMOPHONE_MAP[w] = idx; });
  });

  const NUMBER_WORDS = {
    '0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five',
    '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine', '10': 'ten',
    '11': 'eleven', '12': 'twelve', '13': 'thirteen', '14': 'fourteen', '15': 'fifteen',
    '16': 'sixteen', '17': 'seventeen', '18': 'eighteen', '19': 'nineteen', '20': 'twenty',
    '30': 'thirty', '38': 'thirty eight', '40': 'forty', '46': 'forty six',
    '50': 'fifty', '100': 'hundred', '153': 'one hundred fifty three', '5000': 'five thousand'
  };

  const CONTRACTIONS = {
    "i'm": 'i am', "you're": 'you are', "he's": 'he is', "she's": 'she is', "it's": 'it is',
    "we're": 'we are', "they're": 'they are', "that's": 'that is', "what's": 'what is',
    "who's": 'who is', "where's": 'where is', "there's": 'there is', "here's": 'here is',
    "don't": 'do not', "doesn't": 'does not', "didn't": 'did not', "won't": 'will not',
    "wouldn't": 'would not', "can't": 'cannot', "couldn't": 'could not', "isn't": 'is not',
    "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not', "hasn't": 'has not',
    "haven't": 'have not', "hadn't": 'had not', "i've": 'i have', "you've": 'you have',
    "we've": 'we have', "they've": 'they have', "i'll": 'i will', "you'll": 'you will',
    "he'll": 'he will', "we'll": 'we will', "they'll": 'they will', "let's": 'let us'
  };

  const IPA_SPOKEN_NAMES = {
    'ɜːr': '卷舌长音', 'ɜː': '卷舌长音', 'ɝ': '卷舌音',
    'iː': '拉长的衣音', 'uː': '拉长的乌音', 'ɑː': '大口啊音', 'ɔː': '圆唇奥音',
    'eɪ': '双元音诶', 'aɪ': '双元音爱', 'oʊ': '双元音欧', 'aʊ': '双元音奥', 'ɔɪ': '双元音奥衣',
    'tʃ': '类似吃的破擦音', 'dʒ': '类似吉的浊音', 'θ': '咬舌清音', 'ð': '咬舌浊音',
    'ʃ': '类似嘘的卷舌音', 'ʒ': '浊卷舌音', 'ŋ': '后鼻音',
    'æ': '大口哎音', 'ɪ': '短促的衣音', 'ʊ': '短促的乌音', 'ʌ': '短啊音', 'ə': '轻读弱元音',
    'ɹ': '卷舌音', 'r': '卷舌音', 'l': '舌边音', 'v': '上门牙轻咬下唇音', 'w': '双唇收圆音',
    's': '嘶音', 'z': '声带震动的兹音', 't': '轻收尾音', 'd': '轻收尾音', 'p': '闭唇轻收音',
    'k': '轻收尾音', 'f': '咬唇送气音', 'n': '前鼻音', 'm': '闭唇鼻音', 'h': '轻呵气音'
  };

  function getPlainPhonemeName(sym) {
    if (!sym) return '';
    const clean = String(sym).replace(/[\/ˈˌ\s]/g, '');
    return IPA_SPOKEN_NAMES[clean] || IPA_SPOKEN_NAMES[clean[0]] || clean;
  }

  function matchCoachClipKey(tipText, word = '', evalWord = null) {
    const tip = String(tipText || '');
    const w = cleanWord(word);
    if ((evalWord && evalWord.status === 'omit') || /漏读/.test(tip)) return 'omit_tip';
    if (/多读/.test(tip)) return 'insert_tip';
    if (/非常标准|发音很棒|太棒了/.test(tip)) return 'great_tip';
    if (/word/i.test(w) && /world/i.test(tip)) return 'word_world';
    if (/重音节读得偏平|重音偏/.test(tip)) return 'stress_tip';

    const phoneToClip = (sym) => {
      const k = String(sym || '').replace(/[\/ˈˌ\s]/g, '');
      if (k === 'θ') return 'th_clear';
      if (k === 'ð') return 'th_voiced';
      if (k === 'ɜːr' || k === 'ɜː' || k === 'ɝ') return 'er_sound';
      if (k === 'r' || k === 'ɹ') return 'r_sound';
      if (k === 'l') return 'l_sound';
      if (k === 'v') return 'v_sound';
      if (k === 'w') return 'w_sound';
      if (k === 'æ') return 'ae_sound';
      if (k === 'ɪ') return 'ih_sound';
      if (k === 'iː' || k === 'i') return 'iy_sound';
      if (k === 'ʊ') return 'uh_sound';
      if (k === 'uː' || k === 'u') return 'uw_sound';
      if (k === 'ɑː' || k === 'ɔː') return 'aa_ao_sound';
      if (k === 'ŋ') return 'ng_sound';
      if (k === 'ʃ') return 'sh_sound';
      if (k === 'tʃ') return 'ch_sound';
      if (k === 'dʒ') return 'jh_sound';
      if (k === 'z') return 'z_sound';
      if (k === 't' || k === 'd' || k === 'p' || k === 'k') return 'end_plosive';
      return '';
    };

    if (evalWord && Array.isArray(evalWord.phonemes) && evalWord.phonemes.length) {
      const bad = evalWord.phonemes.filter((p) => p.score < 76 && p.symbol).sort((a, b) => a.score - b.score);
      if (bad.length) {
        const hit = phoneToClip(bad[0].symbol) || phoneToClip(bad[0].symbol[0]);
        if (hit) return hit;
      }
    }

    if (/咬舌清音|\/θ\//.test(tip)) return 'th_clear';
    if (/咬舌浊音|\/ð\//.test(tip)) return 'th_voiced';
    if (/咬舌|th/.test(tip)) return /^(the|this|that|these|those|they|them|their|there|with|father|mother|brother|other|another|together|worthy)/.test(w) ? 'th_voiced' : 'th_clear';
    if (/\/l\/.*\/r\/|边音.*卷舌/.test(tip)) return 'l_r_mix';
    if (/咬唇|\/v\//.test(tip)) return 'v_sound';
    if (/双唇收圆|\/w\//.test(tip)) return 'w_sound';
    if (/卷舌长|\/ɜː/.test(tip)) return 'er_sound';
    if (/卷舌|\/r\//.test(tip)) return 'r_sound';
    if (/舌边音|\/l\//.test(tip)) return 'l_sound';
    if (/大口|梅花|\/æ\//.test(tip)) return 'ae_sound';
    if (/短促.*衣|短松|\/ɪ\//.test(tip)) return 'ih_sound';
    if (/拉长.*衣|长紧|\/iː\//.test(tip)) return 'iy_sound';
    if (/长短元音|长元音|短元音/.test(tip)) return 'vowel_len_tip';
    if (/后鼻音|\/ŋ\//.test(tip)) return 'ng_sound';
    if (/嘘|\/ʃ\//.test(tip)) return 'sh_sound';
    if (/\/tʃ\//.test(tip)) return 'ch_sound';
    if (/\/dʒ\//.test(tip)) return 'jh_sound';
    if (/浊化|\/z\//.test(tip)) return 'z_sound';
    if (/词尾|尾音|收住|吞音|爆破/.test(tip)) return 'end_plosive';
    if (/音节|专有名词|重音在/.test(tip) || getProperEntry(w)) return 'proper_noun_tip';
    return 'general_tip';
  }

  // Convert any written coaching tip containing IPA symbols into natural spoken Chinese for zero-basis learners
  function toSpeakableChinese(rawText, stripLeadingWord = '') {
    if (!rawText) return '';
    let s = String(rawText);
    if (stripLeadingWord) {
      const esc = stripLeadingWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      s = s.replace(new RegExp('^\\s*' + esc + '\\s*', 'i'), '');
    }
    // Remove emoji / decorative markers
    s = s.replace(/[⚠️💡🔊🐢🎙✅❌✨📖]/g, '');
    s = s.replace(/本次纠音诊断[:：]/g, '');
    s = s.replace(/发音要领[:：]/g, '');
    // Collapse "【咬舌清音 /θ/】" cleanly into "咬舌清音" without doubling!
    s = s.replace(/【([^】]+?)\s*\/[^\/]+\/】/g, '$1');
    // Replace remaining /ipa/ tokens with beginner-friendly plain Chinese sound descriptions
    s = s.replace(/\/([^\/\s]{1,18})\//g, (_, inner) => {
      const key = inner.replace(/[ˈˌ]/g, '');
      if (IPA_SPOKEN_NAMES[key]) return IPA_SPOKEN_NAMES[key];
      if (key.length > 3) return '';
      return IPA_SPOKEN_NAMES[key[0]] || '';
    });
    s = s.replace(/s\/z\/d\/t/gi, '思、兹、得、特');
    s = s.replace(/薄弱音标/g, '这个音');
    s = s.replace(/音标/g, '发音');
    s = s.replace(/（([^）]{1,14})）/g, '，$1，');
    s = s.replace(/[—–]+/g, '，');
    s = s.replace(/[,，]{2,}/g, '，').replace(/^[，,\s]+/, '').replace(/\s+/g, ' ').trim();
    return s;
  }

  const PHONEME_TIPS = {
    'θ': { cat: 'th_sound', label: 'th 清咬舌音 /θ/', tip: '舌尖轻轻伸到上下门牙之间再送气（不震动声带），切忌读成 /s/。' },
    'ð': { cat: 'th_sound', label: 'th 浊咬舌音 /ð/', tip: '舌尖轻放上下门牙之间同时声带震动，不要读成 /z/ 或 /d/。' },
    'r': { cat: 'l_r_mix', label: '美式卷舌音 /r/', tip: '舌尖向后微卷但不碰口腔顶部，双唇微微收圆。' },
    'ɹ': { cat: 'l_r_mix', label: '美式卷舌音 /r/', tip: '舌尖向后微卷但不碰口腔顶部，双唇微微收圆。' },
    'l': { cat: 'l_r_mix', label: '舌边音 /l/', tip: '词首 /l/ 舌尖抵住上齿龈清晰滑出；词尾暗 /l/ 舌尖轻抬贴上齿龈，不要吞掉。' },
    'v': { cat: 'v_w_mix', label: '唇齿浊摩擦音 /v/', tip: '上门牙轻咬下唇内侧并震动声带，不要用双唇读成 /w/。' },
    'w': { cat: 'v_w_mix', label: '双唇圆音 /w/', tip: '双唇收圆微微前突再滑向后面元音，不要咬唇读成 /v/。' },
    'æ': { cat: 'vowel_len', label: '梅花大口元音 /æ/', tip: '嘴角向两侧拉开、下巴压低发大口“哎”，不要挤成短 /e/。' },
    'ɪ': { cat: 'vowel_len', label: '短松元音 /ɪ/', tip: '口型放松、发音短促干脆，不要拉长成 /iː/（如 live ≠ leave, sin ≠ seen）。' },
    'iː': { cat: 'vowel_len', label: '长紧元音 /iː/', tip: '嘴角微向两侧展开，音长略微饱满（如 sheep, peace, believe）。' },
    'i': { cat: 'vowel_len', label: '长紧元音 /iː/', tip: '嘴角微向两侧展开，保持清晰延展。' },
    'ɜː': { cat: 'l_r_mix', label: '卷舌中元音 /ɜːr/', tip: '舌身向后微微抬起卷舌（如 word, world, eternal, thirst）。' },
    'ɝ': { cat: 'l_r_mix', label: '卷舌中元音 /ɜːr/', tip: '舌身向后微微抬起卷舌，音色浑厚。' },
    'ŋ': { cat: 'final_cons', label: '后鼻音 /ŋ/', tip: '舌根抬起抵住软腭从鼻腔共鸣，不要读成前鼻音 /n/。' },
    'ʃ': { cat: 'final_cons', label: '卷舌擦音 /ʃ/', tip: '双唇微向前噘起送气（类似“嘘”），不要读平。' },
    'tʃ': { cat: 'final_cons', label: '破擦音 /tʃ/', tip: '舌尖抵上齿龈后有力弹出并微噘唇。' },
    'dʒ': { cat: 'final_cons', label: '浊破擦音 /dʒ/', tip: '类似 /tʃ/ 但要震动声带，且不强烈送气（如 Jesus, John, Jerusalem）。' },
    'z': { cat: 'final_cons', label: '浊擦音 /z/', tip: '发音位置同 /s/，但声带必须震动（尤其词尾复数/三单 -s）。' },
    't': { cat: 'final_cons', label: '词尾清爆破音 /t/', tip: '词尾 /t/ 轻轻点收即可，切忌拖出多余的“特/额”元音。' },
    'd': { cat: 'final_cons', label: '词尾浊爆破音 /d/', tip: '词尾 /d/ 声带微震轻收，不要吞掉也不要重读成“得”。' },
    'p': { cat: 'final_cons', label: '双唇爆破音 /p/', tip: '词尾轻闭双唇收住（如 wept, sheep），不要加尾音。' },
    'k': { cat: 'final_cons', label: '软腭爆破音 /k/', tip: '词尾轻收（如 darkness, drink），保持干净利落。' }
  };

  function cleanWord(str) {
    return (str || '')
      .toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
  }

  function normalizeForMatch(str) {
    let w = cleanWord(str);
    if (NUMBER_WORDS[w]) w = NUMBER_WORDS[w];
    return w.replace(/'s$/, 's').replace(/[^a-z0-9']/g, '');
  }

  function lookupLex(word) {
    const lex = global.JOHN_LEX || {};
    const k = cleanWord(word);
    if (!k) return null;
    if (Object.prototype.hasOwnProperty.call(lex, k)) return lex[k];
    const noApos = k.replace(/'s$/, '').replace(/'/g, '');
    if (Object.prototype.hasOwnProperty.call(lex, noApos)) return lex[noApos];
    const stems = [
      noApos.replace(/ies$/, 'y'),
      noApos.replace(/es$/, ''),
      noApos.replace(/s$/, ''),
      noApos.replace(/ed$/, ''),
      noApos.replace(/ed$/, 'e'),
      noApos.replace(/ing$/, ''),
      noApos.replace(/ing$/, 'e')
    ];
    for (const s of stems) {
      if (s && Object.prototype.hasOwnProperty.call(lex, s)) return lex[s];
    }
    return null;
  }

  function getIpa(word) {
    const entry = lookupLex(word);
    return entry && entry[1] ? entry[1] : '';
  }

  function getProperEntry(word) {
    const list = global.JOHN_PROPER || [];
    const low = cleanWord(word);
    return list.find((x) => x.word.toLowerCase() === low) || null;
  }

  function splitSyllablesApprox(word, ipa) {
    const proper = getProperEntry(word);
    if (proper && proper.syllables) return proper.syllables;
    const w = cleanWord(word);
    if (w.length <= 4) return word;
    const chunks = w.match(/[^aeiouy]*[aeiouy]+(?:[^aeiouy](?![aeiouy]))?/gi);
    if (!chunks || chunks.length <= 1) return word;
    return chunks.join(' · ');
  }

  function getTrickyInfo(word) {
    const w = cleanWord(word);
    const ipa = getIpa(w);
    const proper = getProperEntry(w);
    if (proper) {
      return { isTricky: true, cat: proper.cat === '人物' || proper.cat === '地名' ? 'proper_noun' : 'key_word', tip: proper.tip };
    }
    if (/θ|ð/.test(ipa) || (w.includes('th') && w !== 'thomas')) {
      const voiced = ipa.includes('ð') || /^(the|this|that|these|those|they|them|their|there|though|thus|with|father|mother|brother|other|another|together|worthy)/.test(w);
      return {
        isTricky: true,
        cat: 'th_sound',
        tip: voiced ? PHONEME_TIPS['ð'].tip : PHONEME_TIPS['θ'].tip
      };
    }
    if (ipa.includes('v') || /^v|v[aeiou]/.test(w)) {
      return { isTricky: true, cat: 'v_w_mix', tip: PHONEME_TIPS['v'].tip };
    }
    if (/wɜːr|wɜr/.test(ipa) || /^(word|world|work|worship|worthy)/.test(w)) {
      return { isTricky: true, cat: 'l_r_mix', tip: '双唇先收圆发 /w/，紧接卷舌长元音 /ɜːr/；注意区分 word（道）与 world（世界）的词尾。' };
    }
    if (/[lr]/.test(w) && /(light|life|live|love|right|glory|grace|bread|blood|flesh|follow|believe|blind)/.test(w)) {
      return { isTricky: true, cat: 'l_r_mix', tip: '注意清晰区分舌边音 /l/（舌尖抵上齿龈）与卷舌音 /r/（舌尖后卷不触上腭）。' };
    }
    if (/(pt|kt|st|ld|nd|nt|ft)$/.test(w) && w.length >= 4) {
      return { isTricky: true, cat: 'final_cons', tip: '词尾有辅音连缀，轻轻收住即可，避免在末尾多加“额”音，也不要完全吞掉。' };
    }
    if (ipa.includes('æ')) {
      return { isTricky: false, cat: 'vowel_len', tip: PHONEME_TIPS['æ'].tip };
    }
    if (ipa.includes('ɪ') && !ipa.includes('iː')) {
      return { isTricky: false, cat: 'vowel_len', tip: PHONEME_TIPS['ɪ'].tip };
    }
    return { isTricky: false, cat: 'general', tip: '注意重音节饱满清晰，非重读音节轻快过渡。' };
  }

  // Split long ESV verses into natural practice clauses
  function splitIntoClauses(text) {
    if (!text) return [];
    const wordCount = (text.match(/[A-Za-z]+/g) || []).length;
    if (wordCount <= 16) return [text.trim()];
    // Split on strong punctuation while keeping punctuation attached
    const rawParts = text.match(/[^,.;:?!]+[,.;:?!]?[\u201d\u2019"']*/g) || [text];
    const clauses = [];
    let buf = '';
    for (const part of rawParts) {
      const p = part.trim();
      if (!p) continue;
      const cand = buf ? buf + ' ' + p : p;
      const candWords = (cand.match(/[A-Za-z]+/g) || []).length;
      if (buf && candWords > 15) {
        clauses.push(buf.trim());
        buf = p;
      } else {
        buf = cand;
        if (/[.;:?!][\u201d\u2019"']*$/.test(p) && candWords >= 7) {
          clauses.push(buf.trim());
          buf = '';
        }
      }
    }
    if (buf.trim()) {
      if (clauses.length && (buf.match(/[A-Za-z]+/g) || []).length <= 3) {
        clauses[clauses.length - 1] += ' ' + buf.trim();
      } else {
        clauses.push(buf.trim());
      }
    }
    return clauses.length > 1 ? clauses : [text.trim()];
  }

  // Tokenize verse text and attach prosody annotations (stress, linking, pauses, tricky markers)
  function annotateVerseTokens(text) {
    if (!text) return [];
    const rawTokens = text.trim().split(/\s+/).filter(Boolean);
    const tokens = rawTokens.map((raw, idx) => {
      const clean = cleanWord(raw);
      const isWeak = FUNCTION_WORDS.has(clean);
      const endsPunct = /[,.;:?!][\u201d\u2019"']*$/.test(raw);
      const tricky = getTrickyInfo(clean);
      return {
        index: idx,
        raw,
        clean,
        norm: normalizeForMatch(clean),
        ipa: getIpa(clean),
        isWeak,
        isStress: !isWeak && clean.length >= 2,
        pauseAfter: endsPunct && idx < rawTokens.length - 1,
        linkAfter: false,
        isTricky: tricky.isTricky,
        trickyCat: tricky.cat,
        tip: tricky.tip
      };
    });

    // Detect natural Consonant-to-Vowel linking (e.g., "made in", "light of", "Word was" excluded; C + V included)
    for (let i = 0; i < tokens.length - 1; i++) {
      const a = tokens[i];
      const b = tokens[i + 1];
      if (a.pauseAfter || !a.clean || !b.clean) continue;
      const endsConsonant = /[bcdfghjklmnpqrstvwxz]$/.test(a.clean) && !/(gh|w|y)$/.test(a.clean);
      const startsVowel = /^[aeiou]/.test(b.clean) && !/^(uni|use|one|once)/.test(b.clean);
      if (endsConsonant && startsVowel) {
        a.linkAfter = true;
      }
    }
    return tokens;
  }

  // Levenshtein distance for strings/phonemes
  function levenshtein(a, b) {
    const m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[m][n];
  }

  function stripStress(ipa) {
    return (ipa || '').replace(/[ˈˌː.\s]/g, '');
  }

  function wordSimilarity(targetWord, spokenWord) {
    const t = normalizeForMatch(targetWord);
    const s = normalizeForMatch(spokenWord);
    if (!t || !s) return 0;
    if (t === s) return 1.0;
    if (HOMOPHONE_MAP[t] !== undefined && HOMOPHONE_MAP[t] === HOMOPHONE_MAP[s]) return 0.99;

    const ipaT = stripStress(getIpa(t));
    const ipaS = stripStress(getIpa(s));
    let phonSim = 0;
    if (ipaT && ipaS) {
      if (ipaT === ipaS) return 0.98;
      const d = levenshtein(ipaT, ipaS);
      phonSim = Math.max(0, 1 - d / Math.max(ipaT.length, ipaS.length));
    }
    const charD = levenshtein(t, s);
    const charSim = Math.max(0, 1 - charD / Math.max(t.length, s.length));
    return ipaT && ipaS ? (phonSim * 0.65 + charSim * 0.35) : charSim;
  }

  function diagnoseSubstitution(targetToken, spokenWord) {
    const t = targetToken.clean;
    const s = cleanWord(spokenWord);
    const ipaT = targetToken.ipa || getIpa(t);
    const ipaS = getIpa(s);
    const baseTip = getTrickyInfo(t);

    // Specific high-frequency Chinese learner confusion pairs
    if (t === 'word' && s === 'world') {
      return {
        cat: 'l_r_mix',
        message: `把 ${targetToken.raw} /wɜːrd/ 读成了 world /wɜːrld/：去掉词尾多余的 /l/，卷舌后直接轻点 /d/。`
      };
    }
    if (t === 'world' && s === 'word') {
      return {
        cat: 'l_r_mix',
        message: `把 ${targetToken.raw} /wɜːrld/ 读成了 word：卷舌后舌尖需抬起触上齿龈带出暗音 /l/，再收 /d/。`
      };
    }
    if ((/θ|ð/.test(ipaT) || t.includes('th')) && !s.includes('th')) {
      return {
        cat: 'th_sound',
        message: `${targetToken.raw} /${ipaT || 'θ/ð'}/ 被识别成 "${spokenWord}"：重点检查 th 咬舌音，舌尖须轻放在上下门牙之间，不要读成 s/z/d/t。`
      };
    }
    if ((t.startsWith('l') && s.startsWith('r')) || (t.startsWith('r') && s.startsWith('l'))) {
      return {
        cat: 'l_r_mix',
        message: `${targetToken.raw} 被听成了 "${spokenWord}"：典型的 /l/ 与 /r/ 混淆！发 /l/ 舌尖抵上齿龈，发 /r/ 舌尖向后卷起不碰上腭。`
      };
    }
    if ((t.includes('v') && s.includes('w')) || (t.includes('w') && s.includes('v')) || (t.includes('v') && s.includes('f'))) {
      return {
        cat: 'v_w_mix',
        message: `${targetToken.raw} 被听成了 "${spokenWord}"：注意区分 /v/（上门牙轻咬下唇震动）与 /w/（双唇收圆前突）。`
      };
    }
    if ((ipaT.includes('iː') && ipaS.includes('ɪ')) || (ipaT.includes('ɪ') && ipaS.includes('iː'))) {
      return {
        cat: 'vowel_len',
        message: `${targetToken.raw} /${ipaT}/ 被听成了 "${spokenWord}"：注意长元音 /iː/ 与短元音 /ɪ/ 的口型松紧和时长区别。`
      };
    }
    if (s && t.startsWith(s) && t.length - s.length <= 2) {
      return {
        cat: 'final_cons',
        message: `${targetToken.raw} 词尾辅音偏弱（被听成 "${spokenWord}"）：注意把末尾音素清晰轻收出来，不要吞尾音。`
      };
    }
    return {
      cat: baseTip.cat === 'general' ? 'substitution' : baseTip.cat,
      message: `${targetToken.raw}${ipaT ? ' /' + ipaT + '/' : ''} 被听成了 "${spokenWord}"。${baseTip.tip}`
    };
  }

  function tokenizeSpokenTranscript(transcript, targetText = '') {
    const text = (transcript || '').toLowerCase().replace(/[’‘`]/g, "'");
    const targetLow = (targetText || '').toLowerCase().replace(/[’‘`]/g, "'");
    const raw = text.replace(/[^a-z0-9'\s]/g, ' ').split(/\s+/).filter(Boolean);
    const out = [];
    for (const tok of raw) {
      if (NUMBER_WORDS[tok]) {
        out.push(...NUMBER_WORDS[tok].split(' '));
      } else if (CONTRACTIONS[tok] && !targetLow.includes(tok)) {
        out.push(...CONTRACTIONS[tok].split(' '));
      } else {
        out.push(tok);
      }
    }
    return out;
  }

  // Phoneme-weighted Needleman-Wunsch alignment for free browser ASR mode
  function evaluateTranscript({ targetText, transcript, alternatives = [], confidence = 0.9, durationSec = 0, acoustic = null }) {
    const tokens = annotateVerseTokens(targetText);
    const spoken = tokenizeSpokenTranscript(transcript, targetText);
    const altWordSet = new Set();
    alternatives.forEach((alt) => {
      tokenizeSpokenTranscript(alt, targetText).forEach((w) => altWordSet.add(normalizeForMatch(w)));
    });

    const m = tokens.length;
    const n = spoken.length;
    const GAP = -0.45;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    const bt = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0)); // 1=diag, 2=up(omit), 3=left(ins)

    for (let i = 1; i <= m; i++) { dp[i][0] = i * GAP; bt[i][0] = 2; }
    for (let j = 1; j <= n; j++) { dp[0][j] = j * GAP; bt[0][j] = 3; }

    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const sim = wordSimilarity(tokens[i - 1].clean, spoken[j - 1]);
        // Tiny positional bias breaks ties on repeated words (e.g. "God ... God") in favor of contiguous prefix alignment
        const posBias = -0.0002 * Math.abs((i - 1) - (j - 1));
        const matchScore = (sim >= 0.95 ? 1.5 : (sim >= 0.5 ? sim * 1.15 - 0.1 : -0.65)) + posBias;
        const diag = dp[i - 1][j - 1] + matchScore;
        const up = dp[i - 1][j] + GAP;
        const left = dp[i][j - 1] + GAP;
        if (diag >= up && diag >= left) {
          dp[i][j] = diag; bt[i][j] = 1;
        } else if (up >= left) {
          dp[i][j] = up; bt[i][j] = 2;
        } else {
          dp[i][j] = left; bt[i][j] = 3;
        }
      }
    }

    // Backtrack
    const aligned = [];
    const insertions = [];
    let i = m, j = n;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && bt[i][j] === 1) {
        aligned.push({ target: tokens[i - 1], spoken: spoken[j - 1] });
        i--; j--;
      } else if (i > 0 && (j === 0 || bt[i][j] === 2)) {
        aligned.push({ target: tokens[i - 1], spoken: null });
        i--;
      } else {
        insertions.push(spoken[j - 1]);
        j--;
      }
    }
    aligned.reverse();
    insertions.reverse();

    const confFactor = Math.max(0.75, Math.min(1, confidence || 0.9));
    const wordResults = [];
    const feedback = [];
    const weaknessHits = {};

    const addWeakness = (cat) => {
      if (!cat || cat === 'general' || cat === 'substitution') return;
      weaknessHits[cat] = (weaknessHits[cat] || 0) + 1;
    };

    let accSum = 0;
    let spokenCount = 0;

    for (const pair of aligned) {
      const tok = pair.target;
      const sp = pair.spoken;
      if (!sp) {
        // Check if it appeared in alternative hypotheses (soft partial credit)
        if (altWordSet.has(tok.norm)) {
          const score = 74;
          accSum += score;
          spokenCount++;
          wordResults.push({
            index: tok.index,
            word: tok.raw,
            clean: tok.clean,
            ipa: tok.ipa,
            spoken: tok.clean,
            score,
            status: 'warn',
            errorType: 'Close',
            tip: `系统在备选结果中听到了 ${tok.raw}，但清晰度偏弱，建议稍微放慢并咬字更清楚。`,
            phonemes: []
          });
          feedback.push({ word: tok.raw, clean: tok.clean, level: 'warn', text: `${tok.raw} 清晰度偏弱（接近正确），可以稍微放慢、把重音读出来。` });
        } else {
          wordResults.push({
            index: tok.index,
            word: tok.raw,
            clean: tok.clean,
            ipa: tok.ipa,
            spoken: '',
            score: 0,
            status: 'omit',
            errorType: 'Omission',
            tip: `漏读了 ${tok.raw}${tok.ipa ? ' /' + tok.ipa + '/' : ''}，或因语速过快被吞音。${tok.tip}`,
            phonemes: []
          });
          addWeakness(tok.trickyCat);
          feedback.push({ word: tok.raw, clean: tok.clean, level: 'err', text: `漏读 ${tok.raw}${tok.ipa ? ' /' + tok.ipa + '/' : ''}：可先点该词慢速跟读一遍。` });
        }
        continue;
      }

      spokenCount++;
      const sim = wordSimilarity(tok.clean, sp);
      if (sim >= 0.95) {
        const score = Math.round(90 + 10 * confFactor);
        accSum += score;
        wordResults.push({
          index: tok.index,
          word: tok.raw,
          clean: tok.clean,
          ipa: tok.ipa,
          spoken: sp,
          score,
          status: 'ok',
          errorType: 'None',
          tip: tok.tip,
          phonemes: []
        });
      } else if (sim >= 0.7 || altWordSet.has(tok.norm)) {
        const score = Math.round(68 + sim * 16);
        accSum += score;
        const diag = diagnoseSubstitution(tok, sp);
        addWeakness(diag.cat);
        wordResults.push({
          index: tok.index,
          word: tok.raw,
          clean: tok.clean,
          ipa: tok.ipa,
          spoken: sp,
          score,
          status: 'warn',
          errorType: 'Mispronunciation',
          tip: diag.message,
          phonemes: []
        });
        feedback.push({ word: tok.raw, clean: tok.clean, level: 'warn', text: diag.message });
      } else {
        const score = Math.round(Math.max(22, sim * 62));
        accSum += score;
        const diag = diagnoseSubstitution(tok, sp);
        addWeakness(diag.cat);
        wordResults.push({
          index: tok.index,
          word: tok.raw,
          clean: tok.clean,
          ipa: tok.ipa,
          spoken: sp,
          score,
          status: 'err',
          errorType: 'Mispronunciation',
          tip: diag.message,
          phonemes: []
        });
        feedback.push({ word: tok.raw, clean: tok.clean, level: 'err', text: diag.message });
      }
    }

    const completeness = m ? Math.round((spokenCount / m) * 100) : 0;
    const accuracy = m ? Math.round(accSum / m) : 0;

    // Rhythm / WPM score
    let wpm = 0;
    let fluency = 82;
    if (durationSec > 0.6 && spokenCount > 0) {
      wpm = Math.round((spokenCount / durationSec) * 60);
      if (wpm >= 95 && wpm <= 165) fluency = 94;
      else if (wpm >= 70 && wpm <= 195) fluency = 82;
      else fluency = 68;
      if (acoustic && acoustic.longPauses >= 2) fluency = Math.max(55, fluency - acoustic.longPauses * 6);
    } else if (completeness < 60) {
      fluency = Math.max(45, completeness);
    }

    const insertionPenalty = Math.min(12, insertions.length * 4);
    const overall = Math.max(0, Math.min(100, Math.round(accuracy * 0.62 + completeness * 0.23 + fluency * 0.15) - insertionPenalty));

    if (insertions.length > 0) {
      feedback.push({
        word: insertions.slice(0, 3).join(' '),
        clean: '',
        level: 'warn',
        text: `检测到多读词（${insertions.slice(0, 4).join(', ')}），注意贴合原文节奏，避免重复起头。`
      });
    }
    if (wpm > 175) {
      feedback.push({ word: '语速', clean: '', level: 'warn', text: `当前语速约 ${wpm} 词/分，偏快容易吞掉词尾辅音，建议放慢到 110–145 词/分。` });
    } else if (wpm > 0 && wpm < 65 && m >= 5) {
      feedback.push({ word: '流畅度', clean: '', level: 'warn', text: `当前语速约 ${wpm} 词/分，略偏慢；可先按上方意群停顿“|”分句熟读再连起来。` });
    }
    if (!feedback.length && overall >= 85) {
      feedback.push({ word: '太棒了', clean: '', level: 'ok', text: '整句咬字清晰、完整度很高！可以试着点「原声对比」微调重音起伏和连读流畅度。' });
    }

    return {
      engine: 'browser',
      engineLabel: '浏览器免费纠音',
      overall,
      accuracy,
      completeness,
      fluency,
      prosody: null,
      wpm,
      transcript,
      wordResults,
      insertions,
      feedback: feedback.slice(0, 7),
      weaknessHits
    };
  }

  // Encode JS string as UTF-8 Base64 for Azure Pronunciation-Assessment header
  function toBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  // Call Microsoft Azure AI Speech Pronunciation Assessment REST API directly from browser
  async function evaluateWithAzure({ wavBlob, targetText, key, region }) {
    const cleanRegion = (region || 'eastasia').trim().toLowerCase();
    const cleanKey = (key || '').trim();
    if (!cleanKey) throw new Error('未填写 Azure 语音密钥');

    const config = {
      ReferenceText: targetText,
      GradingSystem: 'HundredMark',
      Granularity: 'Phoneme',
      Dimension: 'Comprehensive',
      EnableMiscue: true,
      EnableProsodyAssessment: true,
      PhonemeAlphabet: 'IPA'
    };

    const url = `https://${encodeURIComponent(cleanRegion)}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US&format=detailed`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': cleanKey,
        'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
        'Accept': 'application/json',
        'Pronunciation-Assessment': toBase64Utf8(JSON.stringify(config))
      },
      body: wavBlob
    });

    if (res.status === 401 || res.status === 403) {
      throw new Error('Azure 密钥或区域不正确（401/403），请检查设置。');
    }
    if (!res.ok) {
      throw new Error(`Azure 语音服务返回 HTTP ${res.status}`);
    }

    const data = await res.json();
    if (data.RecognitionStatus !== 'Success' || !data.NBest || !data.NBest.length) {
      throw new Error('未清晰识别到英文语音，请靠近麦克风重试。');
    }

    const best = data.NBest[0];
    const pa = best.PronunciationAssessment || {};
    const azWords = best.Words || [];
    const tokens = annotateVerseTokens(targetText);
    const wordResults = [];
    const feedback = [];
    const weaknessHits = {};
    const insertions = [];

    const addWeakness = (cat) => {
      if (!cat || cat === 'general') return;
      weaknessHits[cat] = (weaknessHits[cat] || 0) + 1;
    };

    // Match Azure returned words (skipping Insertions when mapping back to display tokens)
    const refAzWords = [];
    for (const aw of azWords) {
      const errType = (aw.PronunciationAssessment && aw.PronunciationAssessment.ErrorType) || aw.ErrorType || 'None';
      if (errType === 'Insertion') {
        insertions.push(aw.Word);
      } else {
        refAzWords.push(aw);
      }
    }

    tokens.forEach((tok, idx) => {
      const aw = refAzWords[idx] || null;
      if (!aw) {
        wordResults.push({
          index: tok.index,
          word: tok.raw,
          clean: tok.clean,
          ipa: tok.ipa,
          spoken: '',
          score: 0,
          status: 'omit',
          errorType: 'Omission',
          tip: `漏读了 ${tok.raw}。${tok.tip}`,
          phonemes: []
        });
        return;
      }
      const wpa = aw.PronunciationAssessment || {};
      const errType = wpa.ErrorType || aw.ErrorType || 'None';
      const score = Math.round(wpa.AccuracyScore ?? aw.AccuracyScore ?? 0);
      const phonemes = (aw.Phonemes || []).map((p) => {
        const ps = Math.round((p.PronunciationAssessment && p.PronunciationAssessment.AccuracyScore) ?? p.AccuracyScore ?? 0);
        return { symbol: p.Phoneme || '', score: ps };
      });

      let status = 'ok';
      if (errType === 'Omission') status = 'omit';
      else if (errType === 'Mispronunciation' || score < 62) status = 'err';
      else if (score < 84) status = 'warn';

      // Build specific phoneme coaching tip
      const badPhones = phonemes.filter((p) => p.score < 74 && p.symbol);
      let tip = tok.tip;
      if (status === 'omit') {
        tip = `漏读了 ${tok.raw}${tok.ipa ? ' /' + tok.ipa + '/' : ''}，放慢一点重新带出该词。`;
        addWeakness(tok.trickyCat);
        feedback.push({ word: tok.raw, clean: tok.clean, level: 'err', text: tip });
      } else if (status === 'err' || status === 'warn') {
        if (badPhones.length) {
          const worst = badPhones.sort((a, b) => a.score - b.score)[0];
          const pInfo = PHONEME_TIPS[worst.symbol] || PHONEME_TIPS[worst.symbol[0]];
          const pName = getPlainPhonemeName(worst.symbol);
          if (pInfo) {
            addWeakness(pInfo.cat);
            tip = `薄弱发音【${pName} /${worst.symbol}/】（${worst.score}分）：${pInfo.tip}`;
          } else {
            addWeakness(tok.trickyCat);
            tip = `薄弱发音【${pName} /${worst.symbol}/】（${worst.score}分）：请点下方「慢速拆解」多跟读两遍。`;
          }
        } else {
          addWeakness(tok.trickyCat);
        }
        feedback.push({
          word: tok.raw,
          clean: tok.clean,
          level: status === 'err' ? 'err' : 'warn',
          text: `${tok.raw}（${score}分）— ${tip}`
        });
      }

      wordResults.push({
        index: tok.index,
        word: tok.raw,
        clean: tok.clean,
        ipa: tok.ipa,
        spoken: aw.Word || tok.clean,
        score,
        status,
        errorType: errType,
        tip,
        phonemes
      });
    });

    const accuracy = Math.round(pa.AccuracyScore ?? best.AccuracyScore ?? 0);
    const fluency = Math.round(pa.FluencyScore ?? best.FluencyScore ?? 0);
    const completeness = Math.round(pa.CompletenessScore ?? best.CompletenessScore ?? 0);
    const prosody = pa.ProsodyScore !== undefined ? Math.round(pa.ProsodyScore) : null;
    const overall = Math.round(pa.PronScore ?? best.PronScore ?? ((accuracy + fluency + completeness) / 3));

    if (insertions.length) {
      feedback.push({ word: insertions.join(' '), clean: '', level: 'warn', text: `多读了词：${insertions.join(', ')}` });
    }
    if (!feedback.length && overall >= 85) {
      feedback.push({ word: '非常标准', clean: '', level: 'ok', text: '音素准确度与语调都很棒！可点击任意单词查看每个音标的细项得分。' });
    }

    return {
      engine: 'azure',
      engineLabel: 'Azure 专业音素级',
      overall,
      accuracy,
      completeness,
      fluency,
      prosody,
      wpm: null,
      transcript: data.DisplayText || best.Display || '',
      wordResults,
      insertions,
      feedback: feedback.slice(0, 8),
      weaknessHits
    };
  }

  // Map Tencent Cloud SOE (ARPAbet / KK / CMU-style) phoneme symbols to standard IPA
  const SOE_TO_IPA = {
    'aa': 'ɑː', 'ae': 'æ', 'ah': 'ʌ', 'ao': 'ɔː', 'aw': 'aʊ', 'ax': 'ə', 'ay': 'aɪ',
    'b': 'b', 'ch': 'tʃ', 'd': 'd', 'dh': 'ð', 'eh': 'e', 'er': 'ɜːr', 'ey': 'eɪ',
    'f': 'f', 'g': 'ɡ', 'hh': 'h', 'ih': 'ɪ', 'iy': 'iː', 'jh': 'dʒ', 'k': 'k',
    'l': 'l', 'm': 'm', 'n': 'n', 'ng': 'ŋ', 'ow': 'oʊ', 'oy': 'ɔɪ', 'p': 'p',
    'r': 'r', 's': 's', 'sh': 'ʃ', 't': 't', 'th': 'θ', 'uh': 'ʊ', 'uw': 'uː',
    'v': 'v', 'w': 'w', 'y': 'j', 'z': 'z', 'zh': 'ʒ'
  };

  function mapSoePhoneToIpa(rawPhone) {
    const raw = (rawPhone || '').trim();
    if (!raw) return '';
    const key = raw.toLowerCase().replace(/[0-9]/g, '');
    return SOE_TO_IPA[key] || raw;
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(new Error('音频编码失败'));
      reader.readAsDataURL(blob);
    });
  }

  // Call Tencent Cloud SOE New-Age (智聆口语评测新版 WebSocket) via user's SCF signing proxy
  // 1) Request short-lived signed wss://soe.cloud.tencent.com/soe/api/{appid} URL from SCF
  // 2) Connect directly over WebSocket (rec_mode=1, voice_format=1 WAV), send full WAV + {"type":"end"}
  // 3) Parse real phoneme-level & stress-level evaluation result!
  async function evaluateWithTencentSoe({ wavBlob, targetText, proxyUrl, accessCode = '', singleWord = false }) {
    const url = (proxyUrl || '').trim();
    if (!url) throw new Error('尚未配置腾讯云智聆（SOE）云函数地址');
    const headers = { 'Content-Type': 'application/json' };
    if (accessCode && accessCode.trim()) headers['X-Access-Code'] = accessCode.trim();

    const signRes = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        refText: targetText,
        singleWord: Boolean(singleWord),
        accessCode: (accessCode || '').trim()
      })
    });

    let payload = null;
    try { payload = await signRes.json(); } catch {}
    if (!signRes.ok || !payload || !payload.ok) {
      throw new Error((payload && payload.error) || `腾讯云签名代理返回 HTTP ${signRes.status}`);
    }

    // Backwards-compatible: if proxy returned direct SOE JSON (legacy), parse it
    if (payload.soe) {
      return parseTencentSoeResponse(payload.soe, targetText);
    }

    if (!payload.wsUrl) {
      throw new Error('云函数未返回有效的 WebSocket 签名地址，请确认云函数已更新为新版 index.py');
    }

    const wavBuffer = await wavBlob.arrayBuffer();
    const soeResult = await runTencentSoeWebSocket(payload.wsUrl, wavBuffer);
    return parseTencentSoeResponse(soeResult, targetText);
  }

  function runTencentSoeWebSocket(wsUrl, wavBuffer) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let latestResult = null;
      const ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { ws.close(); } catch {}
          reject(new Error('腾讯云口语评测响应超时（18秒），请重试。'));
        }
      }, 18000);

      const finish = (err, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { ws.close(); } catch {}
        if (err) reject(err);
        else resolve(val);
      };

      ws.onopen = () => {
        try {
          // rec_mode=1 accepts entire 16kHz WAV in a single binary frame, then {"type":"end"}
          ws.send(wavBuffer);
          ws.send(JSON.stringify({ type: 'end' }));
        } catch (err) {
          finish(new Error('发送音频到腾讯云失败：' + (err.message || err)));
        }
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data || '{}'));
          if (msg.code !== undefined && msg.code !== 0) {
            const detail = msg.message || `错误码 ${msg.code}`;
            if (msg.code === 4002) {
              finish(new Error(`腾讯云鉴权失败（4002）：${detail}。请确认已在「口语评测（新版）」购买资源包或开通后付费，并检查 SecretId/SecretKey。`));
            } else if (msg.code === 4003 || /quota|欠费|余额|资源包|not open|未开通/i.test(detail)) {
              finish(new Error(`腾讯云额度未开通或不足（${msg.code}）：${detail}。请在腾讯云「口语评测（新版）」购买资源包或开通后付费。`));
            } else {
              finish(new Error(`腾讯云评测返回错误（${msg.code}）：${detail}`));
            }
            return;
          }
          if (msg.result && typeof msg.result === 'object') {
            latestResult = msg.result;
          }
          if (msg.final === 1) {
            if (latestResult) {
              finish(null, latestResult);
            } else {
              finish(new Error('腾讯云未返回有效发音评分，请靠近麦克风清晰朗读后重试。'));
            }
          }
        } catch {}
      };

      ws.onerror = () => {
        finish(new Error('连接腾讯云智聆（wss://soe.cloud.tencent.com）失败，请检查网络连接。'));
      };

      ws.onclose = () => {
        if (!settled) {
          if (latestResult) finish(null, latestResult);
          else finish(new Error('腾讯云评测连接提前关闭，请确认已在「口语评测（新版）」开通后付费或购买资源包。'));
        }
      };
    });
  }

  function parseTencentSoeResponse(soe, targetText) {
    const tokens = annotateVerseTokens(targetText);
    const soeWords = Array.isArray(soe.Words) ? soe.Words : [];
    const wordResults = [];
    const feedback = [];
    const weaknessHits = {};
    const insertions = [];

    const addWeakness = (cat) => {
      if (!cat || cat === 'general') return;
      weaknessHits[cat] = (weaknessHits[cat] || 0) + 1;
    };

    // MatchTag: 0=match, 1=insertion, 2=omission, 3=mispronunciation, 4=not in dict
    const refSoeWords = [];
    for (const sw of soeWords) {
      if (sw.MatchTag === 1) {
        if (sw.Word) insertions.push(sw.Word);
      } else {
        refSoeWords.push(sw);
      }
    }

    let accAccum = 0;
    let validCnt = 0;

    tokens.forEach((tok, idx) => {
      const sw = refSoeWords[idx] || null;
      if (!sw || sw.MatchTag === 2) {
        wordResults.push({
          index: tok.index,
          word: tok.raw,
          clean: tok.clean,
          ipa: tok.ipa,
          spoken: '',
          score: 0,
          status: 'omit',
          errorType: 'Omission',
          tip: `漏读了 ${tok.raw}${tok.ipa ? ' /' + tok.ipa + '/' : ''}，试着放慢节奏清晰带出。${tok.tip}`,
          phonemes: []
        });
        addWeakness(tok.trickyCat);
        feedback.push({ word: tok.raw, clean: tok.clean, level: 'err', text: `漏读 ${tok.raw}${tok.ipa ? ' /' + tok.ipa + '/' : ''}：可点击该词慢速跟读。` });
        return;
      }

      const rawScore = typeof sw.PronAccuracy === 'number' && sw.PronAccuracy >= 0 ? sw.PronAccuracy : 0;
      const score = Math.max(0, Math.min(100, Math.round(rawScore)));
      accAccum += score;
      validCnt++;

      const phoneInfos = Array.isArray(sw.PhoneInfos) ? sw.PhoneInfos : [];
      const phonemes = phoneInfos
        .filter((p) => p && p.Phone && p.Phone !== 'sil')
        .map((p) => ({
          symbol: mapSoePhoneToIpa(p.Phone),
          score: typeof p.PronAccuracy === 'number' && p.PronAccuracy >= 0 ? Math.round(p.PronAccuracy) : 0,
          stressMissed: Boolean(p.Stress && !p.DetectedStress)
        }));

      const stressMissed = phonemes.some((p) => p.stressMissed);
      let status = 'ok';
      if (sw.MatchTag === 3 || score < 62) status = 'err';
      else if (score < 82) status = 'warn';

      const badPhones = phonemes.filter((p) => p.score < 72 && p.symbol);
      let tip = tok.tip;
      if (status === 'err' || status === 'warn') {
        if (badPhones.length) {
          const worst = badPhones.slice().sort((a, b) => a.score - b.score)[0];
          const pInfo = PHONEME_TIPS[worst.symbol] || PHONEME_TIPS[worst.symbol[0]];
          const pName = getPlainPhonemeName(worst.symbol);
          if (pInfo) {
            addWeakness(pInfo.cat);
            tip = `薄弱发音【${pName} /${worst.symbol}/】（${worst.score}分）：${pInfo.tip}`;
          } else {
            addWeakness(tok.trickyCat);
            tip = `薄弱发音【${pName} /${worst.symbol}/】（${worst.score}分）：${tok.tip}`;
          }
        } else if (stressMissed) {
          addWeakness('proper_noun');
          tip = `重音节读得偏平，注意把重音拍读得更饱满响亮。${tok.tip}`;
        } else {
          addWeakness(tok.trickyCat);
        }
        feedback.push({
          word: tok.raw,
          clean: tok.clean,
          level: status === 'err' ? 'err' : 'warn',
          text: `${tok.raw}（${score}分）— ${tip}`
        });
      }

      wordResults.push({
        index: tok.index,
        word: tok.raw,
        clean: tok.clean,
        ipa: tok.ipa,
        spoken: sw.Word || tok.clean,
        score,
        status,
        errorType: sw.MatchTag === 3 ? 'Mispronunciation' : 'None',
        stressMissed,
        tip,
        phonemes
      });
    });

    const overall = typeof soe.SuggestedScore === 'number' && soe.SuggestedScore >= 0
      ? Math.round(soe.SuggestedScore)
      : (validCnt ? Math.round(accAccum / validCnt) : 0);
    const accuracy = typeof soe.PronAccuracy === 'number' && soe.PronAccuracy >= 0
      ? Math.round(soe.PronAccuracy)
      : (validCnt ? Math.round(accAccum / validCnt) : 0);
    // Tencent SOE PronFluency & PronCompletion are [0, 1] floats (or -1 in word mode)
    const fluency = typeof soe.PronFluency === 'number' && soe.PronFluency >= 0
      ? Math.round(soe.PronFluency <= 1 ? soe.PronFluency * 100 : soe.PronFluency)
      : accuracy;
    const completeness = typeof soe.PronCompletion === 'number' && soe.PronCompletion >= 0
      ? Math.round(soe.PronCompletion <= 1 ? soe.PronCompletion * 100 : soe.PronCompletion)
      : (tokens.length ? Math.round((validCnt / tokens.length) * 100) : 0);

    if (insertions.length) {
      feedback.push({ word: insertions.slice(0, 3).join(' '), clean: '', level: 'warn', text: `检测到多读词：${insertions.slice(0, 4).join(', ')}` });
    }
    if (!feedback.length && overall >= 85) {
      feedback.push({ word: '发音很棒', clean: '', level: 'ok', text: '腾讯云音素级评测非常标准！点击任意单词可查看每个音标的细项得分。' });
    }

    return {
      engine: 'tencent_soe',
      engineLabel: '腾讯云智聆音素级',
      overall,
      accuracy,
      completeness,
      fluency,
      prosody: null,
      wpm: null,
      transcript: tokens.map((t, i) => (wordResults[i] && wordResults[i].status !== 'omit' ? t.raw : '')).filter(Boolean).join(' '),
      wordResults,
      insertions,
      feedback: feedback.slice(0, 8),
      weaknessHits
    };
  }

  async function testTencentSoeConnection(proxyUrl, accessCode = '') {
    const url = (proxyUrl || '').trim();
    if (!url) return { ok: false, message: '请先输入腾讯云云函数 URL（如 https://xxx.scf.tencentcs.com/）' };
    try {
      const sep = url.includes('?') ? '&' : '?';
      const headers = {};
      if (accessCode && accessCode.trim()) headers['X-Access-Code'] = accessCode.trim();
      const res = await fetch(`${url}${sep}ping=1`, { method: 'GET', headers });
      const data = await res.json();
      if (res.ok && data && data.ok) {
        return { ok: true, message: data.message || '连接成功！腾讯云智聆音素级纠音已就绪。' };
      }
      return { ok: false, message: (data && (data.error || data.message)) || `云函数返回 HTTP ${res.status}` };
    } catch (err) {
      return { ok: false, message: '无法连通该云函数地址，请检查 URL 是否正确、是否已开启公网「函数 URL」与 CORS。' };
    }
  }

  // Test Azure key & region with a tiny 0.35s quiet WAV
  async function testAzureConnection(key, region) {
    const cleanRegion = (region || 'eastasia').trim().toLowerCase();
    const cleanKey = (key || '').trim();
    if (!cleanKey) return { ok: false, message: '请先输入 Azure 语音密钥（Key）' };
    const silence = new Float32Array(16000 * 0.35);
    const wav = encodeWav16k(silence, 16000);
    try {
      const url = `https://${encodeURIComponent(cleanRegion)}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US&format=detailed`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': cleanKey,
          'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
          'Accept': 'application/json'
        },
        body: wav
      });
      if (res.ok) return { ok: true, message: `连接成功！已直连微软 Azure（${cleanRegion}），现在可以享受音素级专业纠音。` };
      if (res.status === 401 || res.status === 403) return { ok: false, message: '密钥或区域不匹配（401），请核对 Azure 门户中的 Key 1 与区域代码。' };
      return { ok: false, message: `服务响应异常（HTTP ${res.status}），请检查区域代码是否正确。` };
    } catch (err) {
      return { ok: false, message: '网络连接失败，请检查当前网络状态。' };
    }
  }

  function resampleTo16k(samples, sourceRate) {
    const targetRate = 16000;
    if (!sourceRate || sourceRate === targetRate) return samples;
    const ratio = sourceRate / targetRate;
    const newLen = Math.max(1, Math.round(samples.length / ratio));
    const data = new Float32Array(newLen);
    for (let i = 0; i < newLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      let cnt = 0;
      for (let k = start; k < end; k++) { sum += samples[k]; cnt++; }
      data[i] = cnt ? sum / cnt : 0;
    }
    return data;
  }

  // Studio-grade audio conditioning for real phone/laptop microphones before ASR:
  // 1) Remove DC offset + gentle 80Hz high-pass rumble removal
  // 2) Trim excessive leading/trailing silence (keep 0.2s natural padding)
  // 3) Peak-normalize quiet microphone speech up to 0.85 (max 18x gain)
  function preprocessAudioForAsr(pcm16k) {
    if (!pcm16k || !pcm16k.length) return new Float32Array(0);
    const n = pcm16k.length;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += pcm16k[i];
    const mean = sum / n;

    // 1st-order high-pass filter (~80 Hz at 16kHz) + DC removal
    const cleaned = new Float32Array(n);
    const alpha = 0.969;
    let prevIn = 0;
    let prevOut = 0;
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const x = pcm16k[i] - mean;
      const y = alpha * (prevOut + x - prevIn);
      prevIn = x;
      prevOut = y;
      cleaned[i] = y;
      const a = Math.abs(y);
      if (a > peak) peak = a;
    }

    if (peak < 0.002) return cleaned; // truly dead silent mic

    // Trim excessive leading & trailing dead silence gently (never clip soft word endings)
    const frame = 400; // 25ms @ 16kHz
    const thresh = Math.max(0.0015, peak * 0.025);
    const numFrames = Math.floor(n / frame);
    let firstFrame = 0;
    let lastFrame = Math.max(0, numFrames - 1);
    let foundSpeech = false;
    for (let f = 0; f < numFrames; f++) {
      let e = 0;
      const s = f * frame;
      for (let k = s; k < s + frame; k++) e += cleaned[k] * cleaned[k];
      if (Math.sqrt(e / frame) >= thresh) {
        if (!foundSpeech) { firstFrame = f; foundSpeech = true; }
        lastFrame = f;
      }
    }

    const padLead = 4800;  // 0.30s leading padding
    const padTrail = 7200; // 0.45s trailing padding so soft final words are never clipped
    const startIdx = foundSpeech ? Math.max(0, firstFrame * frame - padLead) : 0;
    const endIdx = foundSpeech ? Math.min(n, (lastFrame + 1) * frame + padTrail) : n;
    const trimmed = cleaned.subarray(startIdx, endIdx);

    // Normalize peak to 0.85 (capped at 18x so quiet phone mics become crisp without blowing up noise floor)
    let trimPeak = 0;
    for (let i = 0; i < trimmed.length; i++) {
      const a = Math.abs(trimmed[i]);
      if (a > trimPeak) trimPeak = a;
    }
    const gain = trimPeak > 0.003 ? Math.min(18, 0.85 / trimPeak) : 1;
    const out = new Float32Array(trimmed.length);
    for (let i = 0; i < trimmed.length; i++) {
      out[i] = Math.max(-1, Math.min(1, trimmed[i] * gain));
    }
    return out;
  }

  // Downsample Float32 PCM to 16kHz 16-bit mono WAV Blob
  function encodeWav16k(samples, sourceRate) {
    const data = resampleTo16k(samples, sourceRate);
    const targetRate = 16000;
    const buffer = new ArrayBuffer(44 + data.length * 2);
    const view = new DataView(buffer);
    const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + data.length * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, targetRate, true);
    view.setUint32(28, targetRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, data.length * 2, true);
    let offset = 44;
    for (let i = 0; i < data.length; i++) {
      const s = Math.max(-1, Math.min(1, data[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      offset += 2;
    }
    return new Blob([buffer], { type: 'audio/wav' });
  }

  // Analyze recorded PCM for waveform bars, active speech ratio, volume & pauses
  function analyzeAcoustic(samples, sampleRate, targetWordCount) {
    const durationSec = samples.length / sampleRate;
    const bars = 68;
    const step = Math.max(1, Math.floor(samples.length / bars));
    const peaks = [];
    let peakMax = 0.001;
    for (let b = 0; b < bars; b++) {
      let sum = 0;
      const start = b * step;
      const end = Math.min(samples.length, start + step);
      for (let k = start; k < end; k++) sum += samples[k] * samples[k];
      const rms = Math.sqrt(sum / Math.max(1, end - start));
      peaks.push(rms);
      if (rms > peakMax) peakMax = rms;
    }

    // Frame-based pause detection (50ms frames)
    const frameSize = Math.max(1, Math.floor(sampleRate * 0.05));
    let activeFrames = 0;
    let silenceRun = 0;
    let longPauses = 0;
    let started = false;
    const threshold = Math.max(0.012, peakMax * 0.14);
    const totalFrames = Math.floor(samples.length / frameSize);
    for (let f = 0; f < totalFrames; f++) {
      let sum = 0;
      const s = f * frameSize;
      for (let k = s; k < s + frameSize; k++) sum += samples[k] * samples[k];
      const rms = Math.sqrt(sum / frameSize);
      if (rms >= threshold) {
        if (started && silenceRun >= 13) longPauses++; // >= 0.65s pause
        started = true;
        silenceRun = 0;
        activeFrames++;
      } else if (started) {
        silenceRun++;
      }
    }

    const activeSec = activeFrames * 0.05;
    const estWpm = activeSec > 0.4 && targetWordCount ? Math.round((targetWordCount / activeSec) * 60) : 0;
    const normPeaks = peaks.map((p) => Math.min(1, p / Math.max(0.04, peakMax)));
    return {
      durationSec,
      activeSec,
      longPauses,
      peakMax,
      tooQuiet: peakMax < 0.02,
      estWpm,
      peaks: normPeaks
    };
  }

  // Pure-JS 16kHz WAV Recorder using Web Audio API (100% iOS Safari & Desktop compatible)
  class WavRecorder {
    constructor(onLevel) {
      this.onLevel = onLevel || (() => {});
      this.stream = null;
      this.ctx = null;
      this.source = null;
      this.processor = null;
      this.chunks = [];
      this.sampleRate = 44100;
      this.active = false;
      this.startedAt = 0;
    }

    async start() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('当前浏览器不支持麦克风录音，请使用 Safari、Edge 或 Chrome 并通过 HTTPS 访问。');
      }
      this.chunks = [];
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      const AC = global.AudioContext || global.webkitAudioContext;
      this.ctx = new AC();
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      this.sampleRate = this.ctx.sampleRate;
      this.source = this.ctx.createMediaStreamSource(this.stream);
      this.processor = this.ctx.createScriptProcessor(4096, 1, 1);
      this.processor.onaudioprocess = (ev) => {
        if (!this.active) return;
        const input = ev.inputBuffer.getChannelData(0);
        const copy = new Float32Array(input.length);
        copy.set(input);
        this.chunks.push(copy);
        let sum = 0;
        for (let i = 0; i < input.length; i += 4) sum += input[i] * input[i];
        const rms = Math.sqrt(sum / (input.length / 4));
        this.onLevel(Math.min(1, rms * 5.2));
      };
      // Connect through zero-gain node to avoid mic feedback echo
      this.muteGain = this.ctx.createGain();
      this.muteGain.gain.value = 0;
      this.source.connect(this.processor);
      this.processor.connect(this.muteGain);
      this.muteGain.connect(this.ctx.destination);
      this.active = true;
      this.startedAt = Date.now();
    }

    stop(targetWordCount = 0) {
      this.active = false;
      const elapsed = (Date.now() - this.startedAt) / 1000;
      try { if (this.processor) this.processor.disconnect(); } catch {}
      try { if (this.source) this.source.disconnect(); } catch {}
      try { if (this.muteGain) this.muteGain.disconnect(); } catch {}
      try { if (this.stream) this.stream.getTracks().forEach((t) => t.stop()); } catch {}
      try { if (this.ctx && this.ctx.state !== 'closed') this.ctx.close(); } catch {}

      const totalLen = this.chunks.reduce((acc, c) => acc + c.length, 0);
      const merged = new Float32Array(totalLen);
      let off = 0;
      for (const c of this.chunks) { merged.set(c, off); off += c.length; }
      const raw16k = resampleTo16k(merged, this.sampleRate);
      const pcm16k = preprocessAudioForAsr(raw16k);
      const wavBlob = encodeWav16k(pcm16k.length >= 1600 ? pcm16k : raw16k, 16000);
      const acoustic = analyzeAcoustic(merged, this.sampleRate, targetWordCount);
      return { wavBlob, pcm16k, acoustic, durationSec: elapsed };
    }
  }

  // Self-hosted Local AI ASR (Moonshine-Tiny ONNX in Web Worker — 100% China-accessible, zero API key!)
  const LocalAiAsr = (() => {
    let worker = null;
    let ready = false;
    let reqId = 0;
    const pending = new Map();
    let progressListeners = new Set();

    function notifyProgress(info) {
      progressListeners.forEach((fn) => {
        try { fn(info); } catch {}
      });
    }

    function ensureWorker() {
      if (worker) return worker;
      if (typeof Worker === 'undefined') {
        throw new Error('当前浏览器不支持 Web Worker 本地 AI 运行环境');
      }
      worker = new Worker('./ai-worker.js?v=4', { type: 'module' });
      worker.onmessage = (ev) => {
        const msg = ev.data || {};
        if (msg.type === 'progress') {
          notifyProgress({ pct: msg.pct, text: msg.text });
        } else if (msg.type === 'ready') {
          ready = true;
          notifyProgress({ pct: 100, text: '本地 AI 语音模型已就绪', ready: true });
        } else if (msg.type === 'status') {
          notifyProgress({ pct: 100, text: msg.text, busy: true });
        } else if (msg.type === 'result') {
          const item = pending.get(msg.id);
          if (item) {
            pending.delete(msg.id);
            item.resolve(msg.text || '');
          }
        } else if (msg.type === 'error') {
          const err = new Error(msg.message || '本地 AI 识别出错');
          if (msg.id && pending.has(msg.id)) {
            const item = pending.get(msg.id);
            pending.delete(msg.id);
            item.reject(err);
          } else {
            pending.forEach((it) => it.reject(err));
            pending.clear();
          }
        }
      };
      worker.onerror = (ev) => {
        const err = new Error(ev.message || '本地 AI 工作线程加载失败');
        pending.forEach((it) => it.reject(err));
        pending.clear();
        worker = null;
        ready = false;
      };
      return worker;
    }

    function preload(onProgress) {
      if (onProgress) progressListeners.add(onProgress);
      try {
        const w = ensureWorker();
        if (!ready) w.postMessage({ type: 'preload', id: ++reqId });
      } catch {}
      return () => { if (onProgress) progressListeners.delete(onProgress); };
    }

    function transcribe(pcm16k, onProgress) {
      return new Promise((resolve, reject) => {
        if (onProgress) progressListeners.add(onProgress);
        try {
          const w = ensureWorker();
          const id = ++reqId;
          pending.set(id, {
            resolve: (txt) => {
              if (onProgress) progressListeners.delete(onProgress);
              resolve(txt);
            },
            reject: (err) => {
              if (onProgress) progressListeners.delete(onProgress);
              reject(err);
            }
          });
          // Pass a fresh transferable copy so main thread keeps original if needed
          const copy = new Float32Array(pcm16k);
          w.postMessage({ type: 'transcribe', id, audio: copy }, [copy.buffer]);
        } catch (err) {
          if (onProgress) progressListeners.delete(onProgress);
          reject(err);
        }
      });
    }

    return {
      isReady: () => ready,
      preload,
      transcribe
    };
  })();

  function detectEnvironment() {
    const ua = navigator.userAgent || '';
    const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isEdge = /Edg\//i.test(ua);
    const isWeChat = /MicroMessenger/i.test(ua);
    const isSafari = /Safari/i.test(ua) && !/Chrome|CriOS|Edg|FxiOS/i.test(ua);
    const isChrome = /Chrome|CriOS/i.test(ua) && !isEdge;
    const hasWebSpeech = Boolean(global.SpeechRecognition || global.webkitSpeechRecognition);
    const hasMic = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    return { isIOS, isEdge, isWeChat, isSafari, isChrome, hasWebSpeech, hasMic };
  }

  global.GraceSpeech = {
    FUNCTION_WORDS,
    PHONEME_TIPS,
    getPlainPhonemeName,
    matchCoachClipKey,
    toSpeakableChinese,
    cleanWord,
    lookupLex,
    getIpa,
    getProperEntry,
    splitSyllablesApprox,
    getTrickyInfo,
    splitIntoClauses,
    annotateVerseTokens,
    evaluateTranscript,
    evaluateWithAzure,
    evaluateWithTencentSoe,
    parseTencentSoeResponse,
    testTencentSoeConnection,
    testAzureConnection,
    encodeWav16k,
    resampleTo16k,
    preprocessAudioForAsr,
    WavRecorder,
    detectEnvironment
  };
})(window);
