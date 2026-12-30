// --- IPX Common Engine ---

const themeDisplayNames = {
  'theme-tiffany': 'Tiffany',
  'theme-usopen': 'US Open',
  'theme-apple': 'Apple',
  'theme-rolex': 'Rolex',
  'theme-porsche': 'Porsche',
  'theme-rolandgarros': 'Roland-Garros',
  'theme-ausopen': 'Australian Open',
  'theme-vice': 'Miami Vice',
  'theme-gulfracing': 'Gulf Racing',
  'theme-masters': 'Masters',
  'theme-wimbledon': 'Wimbledon',
  'theme-monaco': 'Monaco GP',
  'theme-cyberpunk': 'Tokyo Cyberpunk',
  'theme-ferrari': 'Ferrari Corsa',
  'theme-glacier': 'Nordic Glacier',
  'theme-desertclay': 'Desert Clay',
  'theme-astonmartin': 'Aston Martin AMR',
  'theme-solarflare': 'Solar Flare',
  'theme-stealth': 'Stealth Titanium',
  'theme-lakers': 'Showtime',
  'theme-yankees': 'NY Yankees',
  'theme-mets': 'NY Mets',
  'theme-knicks': 'NY Knicks',
  'theme-nets': 'Brooklyn Nets',
  'theme-liberty': 'NY Liberty',
  'theme-giants': 'NY Giants',
  'theme-jets': 'NY Jets',
  'theme-rangers': 'NY Rangers',
  'theme-islanders': 'NY Islanders',
  'theme-nycfc': 'NYCFC'
};

const urlParams = new URLSearchParams(window.location.search);
const timeParam = urlParams.get('time');

function parseExplicitTime(timeStr, baseDate) {
  if (!timeStr) return null;
  const str = timeStr.trim().toUpperCase();
  const match = str.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!match) return null;

  let hours = parseInt(match[1], 10);
  const minutes = match[2] ? parseInt(match[2], 10) : 0;
  const meridian = match[3];

  if (meridian === 'PM' && hours < 12) hours += 12;
  if (meridian === 'AM' && hours === 12) hours = 0;

  const target = new Date(baseDate || new Date());
  target.setHours(hours, minutes, 0, 0);
  return target;
}

const explicitTargetDate = parseExplicitTime(timeParam, new Date());
const hasExplicitAhead = urlParams.has('ahead');
const isNamed60 = window.location.pathname.includes('60');
const defaultAhead = isNamed60 ? '60' : '15';
const lookaheadMinutes = parseInt(urlParams.get('ahead') || defaultAhead, 10);
const isPreview = explicitTargetDate !== null || (hasExplicitAhead && lookaheadMinutes !== 15);

const cycleParam = urlParams.get('cycle');
const isCycling = cycleParam !== null && cycleParam !== 'false';
const cycleSeconds = (isCycling && !isNaN(parseInt(cycleParam, 10)))
  ? Math.max(1, parseInt(cycleParam, 10))
  : 10;
let cycleIndex = 0;

let nextTransitionTargetEpoch = null;

function updateClock() {
  const now = new Date();
  const clockEl = document.getElementById('live-clock');
  if (clockEl) {
    clockEl.textContent = now.toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
  }
  updateCountdown();
}
setInterval(updateClock, 1000);
updateClock();

function updateCountdown() {
  const countdownBox = document.getElementById('countdown-box');
  const countdownVal = document.getElementById('transition-countdown');
  if (!countdownBox || !countdownVal) return;

  if (!nextTransitionTargetEpoch) {
    countdownBox.classList.remove('is-active');
    return;
  }

  const diffMs = nextTransitionTargetEpoch - Date.now();
  if (diffMs > 0 && diffMs <= 15 * 60 * 1000) {
    const totalSecs = Math.floor(diffMs / 1000);
    const m = Math.floor(totalSecs / 60);
    const s = totalSecs % 60;
    countdownVal.textContent = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    countdownBox.classList.add('is-active');
  } else {
    countdownBox.classList.remove('is-active');
  }
}

function applyDynamicTheme(targetTime) {
  const allThemes = Object.keys(themeDisplayNames);
  let themeToApply = 'theme-apple';

  if (isCycling) {
    themeToApply = allThemes[cycleIndex % allThemes.length];
  } else {
    const urlTheme = (urlParams.get('theme') || '').toLowerCase().trim();
    if (urlTheme && allThemes.includes('theme-' + urlTheme)) {
      themeToApply = 'theme-' + urlTheme;
    } else {
      const day = targetTime.getDay(); // 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
      const isTTh = (day === 2 || day === 4);
      const totalMinutes = targetTime.getHours() * 60 + targetTime.getMinutes();
      
      // We define the targetTime boundaries (which occur 15 mins before real-time session starts)
      let boundaries;
      if (isTTh) {
        // T/Th: 7AM, 9AM, 11AM, 2PM (14:00), 4PM (16:00), 6PM (18:00), 8PM (20:00), 10PM (22:00)
        boundaries = [420, 540, 660, 840, 960, 1080, 1200, 1320];
      } else {
        // M/W/F/S/S: 7AM, 9AM, 11AM, 1:30PM (13:30), 3:30PM (15:30), 5:30PM (17:30), 7:30PM (19:30), 9:30PM (21:30)
        boundaries = [420, 540, 660, 810, 930, 1050, 1170, 1290];
      }
      
      const themeSchedule = [
        'theme-stealth',    // Before 7AM
        'theme-tiffany',    // Slot 1
        'theme-usopen',     // Slot 2
        'theme-apple',      // Slot 3
        'theme-rolex',      // Slot 4
        'theme-porsche',    // Slot 5
        'theme-wimbledon',  // Slot 6
        'theme-vice',       // Slot 7
        'theme-cyberpunk'   // Slot 8 (Late night)
      ];

      let slotIndex = 0;
      for (let i = 0; i < boundaries.length; i++) {
        if (totalMinutes >= boundaries[i]) {
          slotIndex = i + 1;
        }
      }
      
      themeToApply = themeSchedule[slotIndex] || 'theme-apple';
    }
  }

  document.body.classList.remove(...allThemes);
  document.body.classList.add(themeToApply);

  const displayName = themeDisplayNames[themeToApply] || 'Default';
  const themePill = document.getElementById('theme-pill');
  if (themePill) {
    themePill.textContent = isCycling
      ? 'Theme: ' + displayName + ' (' + ((cycleIndex % allThemes.length) + 1) + '/' + allThemes.length + ')'
      : 'Theme: ' + displayName;
  }
}

function toSentenceCase(str) {
  if (!str) return '';
  return String(str).replace(/([^\W_]+[^\s-]*) */g, (txt) => {
    return txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase();
  }).trim();
}

function cleanCourtName(rawName) {
  if (!rawName) return '';
  return String(rawName)
    .replace(/\s*\(\s*Livestreaming\s*\)/gi, '')
    .replace(/\s*\(\s*Streaming\s*\)/gi, '')
    .replace(/^Court\s*/i, '')
    .trim();
}

function extractSortedCourts(courtsRaw) {
  if (!courtsRaw) return [];
  const list = Array.isArray(courtsRaw) ? courtsRaw : [courtsRaw];
  return list
    .map(c => cleanCourtName(c && c.CourtName ? c.CourtName : c))
    .filter(Boolean)
    .sort((a, b) => (parseInt(a, 10) || a) - (parseInt(b, 10) || b));
}

function formatCourtsLabel(courts, mode) {
  mode = mode || 'index';
  const arr = Array.isArray(courts) ? courts : Array.from(courts || []);
  if (mode === 'index') {
    return arr.length > 0 ? 'on ' + arr.join(' ') : 'on TBD';
  }
  if (arr.length === 0) return 'Court TBD';
  const prefix = arr.length === 1 ? 'Court' : 'Courts';
  return prefix + ' ' + arr.join(', ');
}

function cleanTitle(rawTitle) {
  if (!rawTitle) return '';
  let fullStr = String(rawTitle).trim();

  // Strip "Play Til 1am" / "Play Until 1am" prefixes, suffixes, and infixes
  fullStr = fullStr
    .replace(/^\s*Play\s*(?:til|until|till)\s*1(?::00)?\s*am\s*[-–—|:]*\s*/gi, '')
    .replace(/\s*\(\s*Play\s*(?:til|until|till)\s*1(?::00)?\s*am\s*\)/gi, '')
    .replace(/\s*[-–—|/]\s*Play\s*(?:til|until|till)\s*1(?::00)?\s*am\b/gi, '')
    .replace(/\bPlay\s*(?:til|until|till)\s*1(?::00)?\s*am\b/gi, '')
    .replace(/[\s\-–—|/:]+$/g, '')
    .replace(/^[\s\-–—|/:]+/g, '')
    .trim();

  // Strip "Afternoon - " and "Lunch Break - " prefixes on Rosters, Sessions, and Tablets (leaving for Events)
  const stripPrefix = (str) => {
    const stripped = str.replace(/^(?:Lunch\s+Break|Afternoon)(?:\s+Open\s+Play)?\s*[-–—|:]\s*/i, '');
    return (stripped && stripped.replace(/\bOpen\s*Play\b/gi, '').trim()) ? stripped : str;
  };

  fullStr = stripPrefix(fullStr);

  // 1. Explicit Skill Level Matching
  if (/intermediate[\s\-–—]+advanced/i.test(fullStr)) {
    return 'Intermediate – Advanced';
  }
  if (/adv(?:anced)?[\s_]*beginner[\s\-–—]+intermediate/i.test(fullStr)) {
    return 'Adv Beginner – Intermediate';
  }
  if (/beginner[\s\-–—]+adv(?:anced)?[\s_]*beginner/i.test(fullStr)) {
    return 'Beginner – Adv Beginner';
  }

  // 2. Segment fallback
  const segments = fullStr.split('|').map(s => s.trim()).filter(Boolean);
  let mainSegment = segments[0] || '';

  const isExcluded = /^(summer|winter|spring|fall|autumn|monday|tuesday|wednesday|thursday|friday|saturday|sunday|open\s*play|play\s*(til|until|till)\s*1\s*am)$/i;
  for (const seg of segments) {
    if (!isExcluded.test(seg)) {
      mainSegment = seg;
      break;
    }
  }

  mainSegment = stripPrefix(mainSegment);

  mainSegment = mainSegment.replace(/Pickleball\s+for\s+Parkinson'?s/gi, 'P4P');
  mainSegment = mainSegment.replace(/[()]/g, '');
  mainSegment = mainSegment
    .replace(/\bSessions?\b/gi, '')
    .replace(/\bOpen\s*Play\b/gi, '')
    .replace(/\bPrime\s*Time\b/gi, '');

  mainSegment = mainSegment.replace(/^[\-–—/,\s]+/, '').replace(/[\-–—/,\s]+$/, '').replace(/\s{2,}/g, ' ').trim();
  mainSegment = mainSegment.replace(/(\d+(?:\.\d+)?)\s*[\-–—]\s*(\d+(?:\.\d+)?)/g, '$1 – $2');

  let formatted = mainSegment;
  let result = formatted || fullStr;
  return result.replace(/^[\s\-–—|/:]+/, '').replace(/[\s\-–—|/:]+$/, '').trim();
}

function isExcludedSession(title, courts) {
  const titleStr = String(title || '');
  if (/^\s*clinic\s*$/i.test(titleStr) || /^\s*drilling\s*$/i.test(titleStr)) return false;
  if (/\b(road|assessment|skill|foundation|hosts?|guests?)s?\b/i.test(titleStr)) return true;
  if (/\bhosts?\s*\/\s*guests?\b/i.test(titleStr)) return true;
  if (/\b(?:pb|pickleball)\s*(?:\d{2,4}|xxx)\b/i.test(titleStr)) return true;
  if (/\b(part(?:y|ies)|birthday|private\s*event)\b/i.test(titleStr)) return true;
  if (/\b(rfx|bounce)\b/i.test(titleStr)) return true;
  if (courts) {
    const courtsArr = Array.isArray(courts) ? courts : Array.from(courts);
    if (courtsArr.some(c => /\b(hosts?|guests?)\b/i.test(String(c && c.CourtName ? c.CourtName : c)))) return true;
  }
  return false;
}

function is457Grouped(context) {
  const checkSet = (s) => {
    if (!s) return false;
    const cleanS = s instanceof Set ? s : new Set(Array.from(s || []).map(cleanCourtName));
    const nums = Array.from(cleanS).map(n => parseInt(cleanCourtName(n), 10)).filter(n => !isNaN(n));
    return nums.includes(4) && nums.includes(5) && nums.includes(7);
  };

  if (context) {
    if (Array.isArray(context)) {
      for (const item of context) {
        if (checkSet(item instanceof Set ? item : (item && item.courts))) return true;
      }
    } else if (typeof context === 'object') {
      for (const item of Object.values(context)) {
        if (checkSet(item instanceof Set ? item : (item && item.courts))) return true;
      }
    }
  }

  if (typeof window !== 'undefined') {
    if (window.allActiveCourtSets && Array.isArray(window.allActiveCourtSets)) {
      for (const s of window.allActiveCourtSets) {
        if (checkSet(s)) return true;
      }
    }
    if (window.currentEventMap && typeof window.currentEventMap === 'object') {
      for (const ev of Object.values(window.currentEventMap)) {
        if (checkSet(ev && ev.courts)) return true;
      }
    }
  }

  return false;
}

// True when another active group already queues at Court 10 Paddle Rack.
// Skips solo Court 8 sets (they are the candidate being redirected).
function isCourt10PaddleRackAssigned(context, selfCourts) {
  const selfKey = (() => {
    if (!selfCourts) return '';
    const nums = Array.from(selfCourts).map(n => parseInt(cleanCourtName(n), 10)).filter(n => !isNaN(n));
    return nums.slice().sort((a, b) => a - b).join(',');
  })();

  const checkSet = (s) => {
    if (!s) return false;
    const cleanS = s instanceof Set ? s : new Set(Array.from(s || []).map(cleanCourtName));
    const nums = Array.from(cleanS).map(n => parseInt(cleanCourtName(n), 10)).filter(n => !isNaN(n));
    if (nums.length === 0) return false;

    const key = nums.slice().sort((a, b) => a - b).join(',');
    if (selfKey && key === selfKey) return false;
    // Other solo Court 8 groups would also redirect under the same rule
    if (nums.length === 1 && nums[0] === 8) return false;

    // Resolve without context: Court 10 rack rules are composition-only, and
    // skipping context avoids re-entering the Court 8 redirect rule.
    const loc = resolveQueueLocation(cleanS, '', null);
    return /court\s*10\s*paddle\s*rack/i.test(loc);
  };

  if (context) {
    if (Array.isArray(context)) {
      for (const item of context) {
        if (checkSet(item instanceof Set ? item : (item && item.courts))) return true;
      }
    } else if (typeof context === 'object') {
      for (const item of Object.values(context)) {
        if (checkSet(item instanceof Set ? item : (item && item.courts))) return true;
      }
    }
  }

  if (typeof window !== 'undefined') {
    if (window.allActiveCourtSets && Array.isArray(window.allActiveCourtSets)) {
      for (const s of window.allActiveCourtSets) {
        if (checkSet(s)) return true;
      }
    }
    if (window.currentEventMap && typeof window.currentEventMap === 'object') {
      for (const ev of Object.values(window.currentEventMap)) {
        if (checkSet(ev && ev.courts)) return true;
      }
    }
  }

  return false;
}

function resolveQueueLocation(courtsSet, customText, context) {
  let location = '';

  if (customText) {
    location = customText;
  } else if (courtsSet && courtsSet.size > 0) {
    const nums = Array.from(courtsSet).map(n => parseInt(cleanCourtName(n), 10)).filter(n => !isNaN(n));

    if (nums.length > 0) {
      // If only Court 3, queue at Court 3 Table
      if (nums.length === 1 && nums[0] === 3) {
        return '📍 - Court 3 Table';
      }

      // Courts 2, 5 pair queues at Court 4 Paddle Rack
      // (must run before the broader 2/3/5/6 Court 6 rules below)
      if (
        (courtsSet.has('2') && courtsSet.has('5') && courtsSet.size === 2) ||
        (nums.length === 2 && nums.includes(2) && nums.includes(5))
      ) {
        return '📍 - Court 4 Paddle Rack';
      }

      // Courts 3, 5, 6, 9 queue at Court 6 Paddle Rack
      if (
        (courtsSet.has('3') && courtsSet.has('5') && courtsSet.has('6') && courtsSet.has('9')) ||
        (nums.includes(3) && nums.includes(5) && nums.includes(6) && nums.includes(9)) ||
        (nums.every(n => [3, 5, 6, 9].includes(n)) && nums.length >= 3)
      ) {
        return '📍 - Court 6 Paddle Rack';
      }

      // Courts 2, 3, 6, 9 queue at Court 6 Paddle Rack
      if (
        (courtsSet.has('2') && courtsSet.has('3') && courtsSet.has('6') && courtsSet.has('9')) ||
        (nums.includes(2) && nums.includes(3) && nums.includes(6) && nums.includes(9)) ||
        (nums.every(n => [2, 3, 6, 9].includes(n)) && nums.length >= 3)
      ) {
        return '📍 - Court 6 Paddle Rack';
      }

      // Courts 1, 2, 5, 6 queue at Court 1 Paddle Rack
      // (must run before the broader 1/2/3/5/6 Court 6 subset rule below)
      if (
        nums.length === 4 &&
        nums.includes(1) && nums.includes(2) && nums.includes(5) && nums.includes(6)
      ) {
        return '📍 - Court 1 Paddle Rack';
      }

      // Courts 1, 2, 3, 5, 6 queue at Court 1 Paddle Rack
      // (must run before the broader 1/2/3/5/6 Court 6 subset rule below)
      if (
        nums.length === 5 &&
        nums.includes(1) && nums.includes(2) && nums.includes(3) &&
        nums.includes(5) && nums.includes(6)
      ) {
        return '📍 - Court 1 Paddle Rack';
      }

      // Courts 1, 2, 3, 6 (or subsets containing 6, and 2, 3, 5, 6) queue at Court 6 Paddle Rack
      if (
        (courtsSet.has('1') && courtsSet.has('2') && courtsSet.has('3') && courtsSet.has('6')) ||
        (nums.every(n => [1, 2, 3, 6].includes(n)) && nums.includes(6)) ||
        (nums.every(n => [1, 2, 3, 5, 6].includes(n)) && nums.includes(6)) ||
        (nums.every(n => [2, 3, 5, 6].includes(n)))
      ) {
        return '📍 - Court 6 Paddle Rack';
      }

      // If only Court 12, queue at Court 12 Table
      if (nums.length === 1 && nums[0] === 12) {
        return '📍 - Court 12 Table';
      }

      // Courts 10, 11, 12 queue at Court 10 Paddle Rack
      const court10Group = [10, 11, 12];
      if (nums.every(n => court10Group.includes(n))) {
        return '📍 - Court 10 Paddle Rack';
      }

      // Courts 9, 10, 11, 12 group queues at Court 10 Paddle Rack
      if (
        ([9, 10, 11, 12].every(n => nums.includes(n)) && !nums.includes(7) && !nums.includes(8)) ||
        (nums.every(n => [9, 10, 11, 12].includes(n)) && nums.length >= 3)
      ) {
        return '📍 - Court 10 Paddle Rack';
      }

      // Any 8 and 10 without a 7
      if (courtsSet.has('8') && courtsSet.has('10') && !courtsSet.has('7')) {
        return '📍 - Court 10 Paddle Rack';
      }

      // Courts 8, 12 group queues at Court 10 Paddle Rack
      if (
        (courtsSet.has('8') && courtsSet.has('12') && courtsSet.size === 2) ||
        (nums.length === 2 && nums.includes(8) && nums.includes(12)) ||
        (nums.includes(8) && nums.includes(12) && !nums.includes(7) && !nums.includes(4))
      ) {
        return '📍 - Court 10 Paddle Rack';
      }

      // Courts 3, 6, 9 queue at Court 6 Table/Rack
      if (
        (courtsSet.has('3') && courtsSet.has('6') && courtsSet.has('9') && courtsSet.size === 3) ||
        (nums.length === 3 && nums.includes(3) && nums.includes(6) && nums.includes(9))
      ) {
        return '📍 - Court 6 Table/Rack';
      }

      // Explicit 2-court pair rules
      if (courtsSet.has('6') && courtsSet.has('9') && courtsSet.size === 2) {
        return '📍 - Court 6 Paddle Rack';
      }
      if (courtsSet.has('9') && courtsSet.has('11') && courtsSet.size === 2) {
        return '📍 - Court 9 Paddle Rack';
      }
      if (courtsSet.has('3') && courtsSet.has('6') && courtsSet.size === 2) {
        return '📍 - Court 6 Paddle Rack';
      }
      if (
        (courtsSet.has('8') && courtsSet.has('9') && courtsSet.size === 2) ||
        (nums.length === 2 && nums.includes(8) && nums.includes(9))
      ) {
        // If 4, 5, 7 is grouped, Court 4, 5, 7 queues at Court 4 Table, leaving Court 7 Paddle Rack for 8, 9
        if (is457Grouped(context)) {
          return '📍 - Court 7 Paddle Rack';
        }
        return '📍 - Court 10 Table - Left';
      }
      if (
        (courtsSet.has('9') && courtsSet.has('10') && courtsSet.size === 2) ||
        (nums.length === 2 && nums.includes(9) && nums.includes(10))
      ) {
        return '📍 - Court 10 Table - Left';
      }

      // Courts 7, 8, 9, 10, 11 (and 7, 8, 10, 11) queue at Court 7 Paddle Rack
      if (
        (courtsSet.has('7') && courtsSet.has('8') && courtsSet.has('9') && courtsSet.has('10') && courtsSet.has('11')) ||
        (courtsSet.has('7') && courtsSet.has('8') && courtsSet.has('10') && courtsSet.has('11') && !courtsSet.has('4'))
      ) {
        return '📍 - Court 7 Paddle Rack';
      }

      // Courts 4, 5, 7, 8, 10 group queues at Court 7 Paddle Rack
      if (
        (courtsSet.has('4') && courtsSet.has('5') && courtsSet.has('7') && courtsSet.has('8') && courtsSet.has('10')) ||
        (nums.includes(4) && nums.includes(5) && nums.includes(7) && nums.includes(8) && nums.includes(10))
      ) {
        return '📍 - Court 7 Paddle Rack';
      }

      // Courts 4, 5, 7, 8, 9 queue at Court 7 Paddle Rack
      // (must run before the broader 4/5/7/8 Court 4 rule below)
      if (
        nums.length === 5 &&
        nums.includes(4) && nums.includes(5) && nums.includes(7) &&
        nums.includes(8) && nums.includes(9)
      ) {
        return '📍 - Court 7 Paddle Rack';
      }

      // Courts 4, 5, 7, 8 group queues at Court 4 Paddle Rack
      if (
        (courtsSet.has('4') && courtsSet.has('5') && courtsSet.has('7') && courtsSet.has('8')) ||
        (nums.includes(4) && nums.includes(5) && nums.includes(7) && nums.includes(8))
      ) {
        return '📍 - Court 4 Paddle Rack';
      }

      // Courts 4, 7, 8 group queues at Court 7 Paddle Rack
      if (nums.includes(4) && nums.includes(7) && nums.includes(8)) {
        return '📍 - Court 7 Paddle Rack';
      }

      // Both Court 4 and Court 7 are present:
      if (courtsSet.has('4') && courtsSet.has('7')) {
        if (courtsSet.has('10') || courtsSet.has('11') || courtsSet.has('12')) {
          return '📍 - Court 7 Paddle Rack';
        }
        return '📍 - Court 4 Table';
      }

      // Priority groupings for 1 and 4
      if (courtsSet.has('1') && courtsSet.has('4')) {
        location = 'Court 1 Paddle Rack';
      }
      // Exact single court assignment
      else if (nums.length === 1) {
        if (nums[0] === 3) {
          location = 'Court 3 Table';
        } else if (nums[0] === 8) {
          // Solo Court 8 normally queues at Court 10 Paddle Rack.
          // When Court 10 rack is already taken and 4/5/7 are grouped
          // (those queue at Court 4 Table, freeing Court 7 rack), use Court 7.
          if (is457Grouped(context) && isCourt10PaddleRackAssigned(context, courtsSet)) {
            location = 'Court 7 Paddle Rack';
          } else {
            location = 'Court 10 Paddle Rack';
          }
        } else if ([2, 5, 6].includes(nums[0])) {
          location = 'Court 6 Paddle Rack';
        } else if ([1, 4, 7, 9, 12].includes(nums[0])) {
          location = 'Court ' + nums[0] + ' Table';
        }
      }
      // Groups containing 4
      else if (courtsSet.has('4')) {
        location = 'Court 4 Table';
      }
      // Groups containing 7 or between 7 - 9
      else if (courtsSet.has('7') || nums.some(n => n >= 7 && n <= 9)) {
        location = 'Court 7 Paddle Rack';
      }
      // Court 1 fallback
      else if (courtsSet.has('1')) {
        location = 'Court 1 Paddle Rack';
      }
      // Priority 6: Courts 10+
      else if (nums.some(n => n >= 10)) {
        location = 'Court 10 Paddle Rack';
      } else {
        const minCourt = Math.min(...nums);
        location = [2, 3, 5, 6].includes(minCourt) ? 'Court 6 Paddle Rack' : 'Court ' + minCourt + ' Paddle Rack';
      }
    }
  }

  if (!location) return '';

  const cleanLoc = location
    .replace(/^📍\s*[-–—]?\s*/i, '')
    .replace(/^queue\s+at\s+/i, '')
    .trim();

  return '📍 - ' + cleanLoc;
}

// --- Unified IPX Pod Court Allocation Engine ---
const PREFERRED_PODS = {
  'Advanced Beginner': ['3', '6', '2', '1', '9'],
  'Intermediate': ['4', '5', '7', '8', '2', '1'],
  'High Intermediate': ['10', '12', '11', '8', '9', '7'],
  'Advanced': ['10', '11', '12', '8', '9', '7']
};

function cleanCourtNumber(c) {
  if (!c) return '';
  return String(c)
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^Court\s*/i, '')
    .trim();
}

function isCourtExcludedFromAllocation(c) {
  if (!c) return true;
  const clean = cleanCourtNumber(c).toLowerCase();
  return clean === '13' || clean.includes('event space');
}

function allocateCourts(levels, courtsList) {
  const cleanCourts = (courtsList || [])
    .map(cleanCourtNumber)
    .filter(c => Boolean(c) && !isCourtExcludedFromAllocation(c));
  const totalCourts = cleanCourts.length;
  if (totalCourts === 0) return {};

  const cleanSet = new Set(cleanCourts);
  const has14781012 = ['1', '4', '7', '8', '10', '12'].every(c => cleanSet.has(c));

  const safeLevels = levels || {};
  const advCount = safeLevels['Advanced'] || 0;
  const highIntCount = safeLevels['High Intermediate'] || 0;
  const advMerged = advCount > 0 && advCount <= 4 && highIntCount > 0;

  const advBegCount = safeLevels['Advanced Beginner'] || 0;
  const intCount = safeLevels['Intermediate'] || 0;
  // In any group that includes 1, 4, 7, 8, 10, 12, force Court 1 as AdvBeg+ even if short on players (< 4).
  const advBegMerged = !has14781012 && (advBegCount > 0 && advBegCount < 4 && intCount > 0);

  const effectiveCounts = { ...safeLevels };
  if (advMerged) {
    effectiveCounts['High Intermediate'] = (effectiveCounts['High Intermediate'] || 0) + advCount;
    effectiveCounts['Advanced'] = 0;
  }
  if (advBegMerged) {
    effectiveCounts['Intermediate'] = (effectiveCounts['Intermediate'] || 0) + advBegCount;
    effectiveCounts['Advanced Beginner'] = 0;
  }

  const standardOrder = ['Advanced Beginner', 'Intermediate', 'High Intermediate', 'Advanced'];
  const activeLevels = standardOrder.filter(lvl => (effectiveCounts[lvl] || 0) > 0);
  const totalEffective = activeLevels.reduce((sum, lvl) => sum + effectiveCounts[lvl], 0);

  // Default allocation if no player choices are present and courts include 1, 4, 7, 8, 10, 12
  if (totalEffective === 0) {
    if (has14781012) {
      return {
        'Advanced Beginner': ['1'],
        'Intermediate': ['4', '7', '8'],
        'High Intermediate': cleanSet.has('11') ? ['10', '11', '12'] : ['10', '12'],
        'Advanced': cleanSet.has('11') ? ['10', '11', '12'] : ['10', '12']
      };
    }
    return {};
  }

  // 12-Court Facility Layout (Dynamic allocation by registered player counts):
  const has12Courts = cleanSet.size === 12 && ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].every(c => cleanSet.has(c));
  if (has12Courts) {
    if (totalEffective === 0 || activeLevels.length === 0) {
      return {
        'Advanced Beginner': ['3', '5', '6', '9'],
        'Intermediate': ['1', '2', '4'],
        'High Intermediate': ['7', '8', '10'],
        'Advanced': ['11', '12']
      };
    }

    const quotas = {};
    const floors = {};
    activeLevels.forEach(lvl => {
      quotas[lvl] = (effectiveCounts[lvl] / totalEffective) * 12;
      floors[lvl] = Math.floor(quotas[lvl]);
    });

    const assignedSum = activeLevels.reduce((sum, lvl) => sum + floors[lvl], 0);
    const remainders = activeLevels.map(lvl => ({
      level: lvl,
      rem: quotas[lvl] - floors[lvl]
    })).sort((a, b) => b.rem - a.rem);

    for (let i = 0; i < (12 - assignedSum); i++) {
      floors[remainders[i].level]++;
    }

    const remCourts = new Set(cleanCourts);
    const assigned = {};
    activeLevels.forEach(lvl => { assigned[lvl] = []; });

    // 1. Advanced takes back courts first (11, 12, 10, 8, 9, 7)
    if (activeLevels.includes('Advanced') && floors['Advanced'] > 0) {
      const needed = floors['Advanced'];
      for (const c of ['11', '12', '10', '8', '9', '7']) {
        if (remCourts.has(c) && assigned['Advanced'].length < needed) {
          assigned['Advanced'].push(c);
          remCourts.delete(c);
        }
      }
    }

    // 2. High Intermediate takes back/mid courts (11, 12, 10, 8, 7, 9, 4)
    if (activeLevels.includes('High Intermediate') && floors['High Intermediate'] > 0) {
      const needed = floors['High Intermediate'];
      for (const c of ['11', '12', '10', '8', '7', '9', '4']) {
        if (remCourts.has(c) && assigned['High Intermediate'].length < needed) {
          assigned['High Intermediate'].push(c);
          remCourts.delete(c);
        }
      }
    }

    // 3. Intermediate takes 1, 2, 4, 5, 7, 8, 3
    if (activeLevels.includes('Intermediate') && floors['Intermediate'] > 0) {
      const needed = floors['Intermediate'];
      for (const c of ['1', '2', '4', '5', '7', '8', '3']) {
        if (remCourts.has(c) && assigned['Intermediate'].length < needed) {
          assigned['Intermediate'].push(c);
          remCourts.delete(c);
        }
      }
    }

    // 4. Advanced Beginner takes 3, 6, 5, 9, 2, 1, 4
    if (activeLevels.includes('Advanced Beginner') && floors['Advanced Beginner'] > 0) {
      const needed = floors['Advanced Beginner'];
      for (const c of ['3', '6', '5', '9', '2', '1', '4']) {
        if (remCourts.has(c) && assigned['Advanced Beginner'].length < needed) {
          assigned['Advanced Beginner'].push(c);
          remCourts.delete(c);
        }
      }
    }

    // Fill any remainder
    activeLevels.forEach(lvl => {
      while (assigned[lvl].length < floors[lvl] && remCourts.size > 0) {
        const first = remCourts.values().next().value;
        assigned[lvl].push(first);
        remCourts.delete(first);
      }
    });

    Object.keys(assigned).forEach(lvl => {
      assigned[lvl].sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999));
    });

    if (advMerged && assigned['High Intermediate']) {
      assigned['Advanced'] = [...assigned['High Intermediate']];
    }
    if (advBegMerged && assigned['Intermediate']) {
      assigned['Advanced Beginner'] = [...assigned['Intermediate']];
    }

    return assigned;
  }

  // 9-Court Facility Layout (Courts 1, 2, 3, 4, 5, 6, 7, 9, 10):
  // - Advanced Beginner: Courts 3, 5, 6, 9
  // - Intermediate: Courts 1, 2, 4
  // - High Intermediate & Advanced: Courts 7, 10
  const has9Courts1234567910 = cleanSet.size === 9 && ['1', '2', '3', '4', '5', '6', '7', '9', '10'].every(c => cleanSet.has(c));
  if (has9Courts1234567910) {
    const assigned = {
      'Advanced Beginner': ['3', '5', '6', '9'],
      'Intermediate': ['1', '2', '4'],
      'High Intermediate': ['7', '10'],
      'Advanced': ['7', '10']
    };
    if (advMerged && assigned['High Intermediate']) assigned['Advanced'] = assigned['High Intermediate'];
    if (advBegMerged && assigned['Intermediate']) assigned['Advanced Beginner'] = assigned['Intermediate'];
    return assigned;
  }

  // Daytime 10-Court Layout without 1 (Courts 3, 4, 5, 6, 7, 8, 9, 10, 11, 12):
  // - Advanced: Courts 11, 12
  // - High Intermediate: Courts 7, 8, 9, 10
  // - Intermediate: Courts 3, 4, 5, 6
  // - Advanced Beginner: Courts 3, 6
  const has3456789101112 = cleanSet.size === 10 && ['3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].every(c => cleanSet.has(c));
  if (has3456789101112) {
    return {
      'Advanced Beginner': ['3', '6'],
      'Intermediate': ['3', '4', '5', '6'],
      'High Intermediate': ['7', '8', '9', '10'],
      'Advanced': ['11', '12']
    };
  }

  // Daytime 9-Court Layout without 1, 7 (Courts 3, 4, 5, 6, 8, 9, 10, 11, 12):
  // - Advanced: Courts 11, 12
  // - High Intermediate: Courts 8, 9, 10
  // - Intermediate: Courts 3, 4, 5, 6
  // - Advanced Beginner: Courts 3, 6
  const has345689101112 = cleanSet.size === 9 && ['3', '4', '5', '6', '8', '9', '10', '11', '12'].every(c => cleanSet.has(c));
  if (has345689101112) {
    return {
      'Advanced Beginner': ['3', '6'],
      'Intermediate': ['3', '4', '5', '6'],
      'High Intermediate': ['8', '9', '10'],
      'Advanced': ['11', '12']
    };
  }

  // Daytime 10-Court Layout (Courts 1, 3, 4, 5, 6, 8, 9, 10, 11, 12):
  // - Advanced: Courts 11, 12
  // - High Intermediate: Courts 8, 9, 10
  // - Intermediate: Courts 1, 3, 4, 5, 6
  // - Advanced Beginner: Court 1
  const has1345689101112 = cleanSet.size === 10 && ['1', '3', '4', '5', '6', '8', '9', '10', '11', '12'].every(c => cleanSet.has(c));
  if (has1345689101112) {
    return {
      'Advanced Beginner': ['1'],
      'Intermediate': ['1', '3', '4', '5', '6'],
      'High Intermediate': ['8', '9', '10'],
      'Advanced': ['11', '12']
    };
  }

  // Daytime 11-Court Layout (Courts 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12):
  // - Advanced: Courts 11, 12
  // - High Intermediate: Courts 7, 8, 9, 10
  // - Intermediate: Courts 1, 3, 4, 5, 6
  // - Advanced Beginner: Court 1
  const has13456789101112 = cleanSet.size === 11 && ['1', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].every(c => cleanSet.has(c));
  if (has13456789101112) {
    return {
      'Advanced Beginner': ['1'],
      'Intermediate': ['1', '3', '4', '5', '6'],
      'High Intermediate': ['7', '8', '9', '10'],
      'Advanced': ['11', '12']
    };
  }

  // Daytime 10-Court Layout with 6 & 7 (Courts 1, 4, 5, 6, 7, 8, 9, 10, 11, 12):
  // - Advanced: Courts 11, 12
  // - High Intermediate: Courts 7, 8, 9, 10
  // - Intermediate: Courts 1, 4, 5, 6
  // - Advanced Beginner: Court 1
  const has1456789101112 = cleanSet.size === 10 && ['1', '4', '5', '6', '7', '8', '9', '10', '11', '12'].every(c => cleanSet.has(c));
  if (has1456789101112) {
    return {
      'Advanced Beginner': ['1'],
      'Intermediate': ['1', '4', '5', '6'],
      'High Intermediate': ['7', '8', '9', '10'],
      'Advanced': ['11', '12']
    };
  }

  // Daytime 9-Court Layout (Courts 1, 4, 5, 7, 8, 9, 10, 11, 12):
  // - Advanced: Courts 11, 12
  // - High Intermediate: Courts 8, 9, 10
  // - Intermediate: Courts 1, 4, 5, 7
  // - Advanced Beginner: Court 1
  const has145789101112 = cleanSet.size === 9 && ['1', '4', '5', '7', '8', '9', '10', '11', '12'].every(c => cleanSet.has(c));
  if (has145789101112) {
    return {
      'Advanced Beginner': ['1'],
      'Intermediate': ['1', '4', '5', '7'],
      'High Intermediate': ['8', '9', '10'],
      'Advanced': ['11', '12']
    };
  }

  // Daytime 8-Court Layout (Courts 1, 4, 5, 8, 9, 10, 11, 12):
  // - Advanced: Courts 11, 12
  // - High Intermediate: Courts 8, 9, 10
  // - Intermediate: Courts 1, 4, 5
  // - Advanced Beginner: Court 1
  const has14589101112 = cleanSet.size === 8 && ['1', '4', '5', '8', '9', '10', '11', '12'].every(c => cleanSet.has(c));
  if (has14589101112) {
    return {
      'Advanced Beginner': ['1'],
      'Intermediate': ['1', '4', '5'],
      'High Intermediate': ['8', '9', '10'],
      'Advanced': ['11', '12']
    };
  }

  // 7-Court Facility Pod Layout: Courts 1, 2, 3, 4, 5, 6, 9
  // - High Intermediate: Courts 1, 2, 4
  // - Intermediate: Courts 3, 5
  // - Advanced Beginner: Courts 6, 9
  // - Advanced: merged with High Intermediate (1, 2, 4)
  const has1234569 = cleanSet.size === 7 && ['1', '2', '3', '4', '5', '6', '9'].every(c => cleanSet.has(c));
  if (has1234569) {
    const assigned = {
      'Advanced Beginner': ['6', '9'],
      'Intermediate': ['3', '5'],
      'High Intermediate': ['1', '2', '4'],
      'Advanced': ['1', '2', '4']
    };
    if (advMerged && assigned['High Intermediate']) assigned['Advanced'] = assigned['High Intermediate'];
    if (advBegMerged && assigned['Intermediate']) assigned['Advanced Beginner'] = assigned['Intermediate'];
    return assigned;
  }

  // Daytime 1, 4, 7, 8, 10, 12 setup rule:
  // Always force Court 1 as AdvBeg+ (even if short on players),
  // Courts 4, 7, 8 for Intermediate / Intermediate+,
  // and Courts 10, 12 (+11) for High Intermediate / High Intermediate+.
  if (has14781012) {
    const assigned = {
      'Advanced Beginner': ['1'],
      'Intermediate': ['4', '7', '8'],
      'High Intermediate': ['10', '12']
    };

    if (cleanSet.has('5')) {
      assigned['Intermediate'].push('5');
      assigned['Intermediate'].sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999));
    }

    if (cleanSet.has('11')) {
      assigned['High Intermediate'].push('11');
      assigned['High Intermediate'].sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999));
    }

    if (activeLevels.includes('Advanced')) {
      if (!advMerged && activeLevels.includes('High Intermediate')) {
        assigned['High Intermediate'] = assigned['High Intermediate'].filter(c => c !== '12');
        assigned['Advanced'] = ['12'];
      } else {
        assigned['Advanced'] = [...assigned['High Intermediate']];
      }
    } else if (advMerged) {
      assigned['Advanced'] = [...assigned['High Intermediate']];
    }

    // Distribute any unassigned extra courts (e.g. 2, 3, 6, 9)
    const assignedFlat = new Set();
    Object.values(assigned).forEach(clist => clist.forEach(c => assignedFlat.add(c)));
    const unassigned = cleanCourts.filter(c => !assignedFlat.has(c));
    for (const extra of unassigned) {
      const advBegCount = effectiveCounts['Advanced Beginner'] || 0;
      const advBegCourtsLen = assigned['Advanced Beginner'] ? assigned['Advanced Beginner'].length : 0;
      const intCount = effectiveCounts['Intermediate'] || 0;
      const intCourtsLen = assigned['Intermediate'] ? assigned['Intermediate'].length : 0;
      const advBegRatio = advBegCount / Math.max(1, advBegCourtsLen);
      const intRatio = intCount / Math.max(1, intCourtsLen);

      // AdvBeg gets Court 2 or 3 if they have at least 5 players (over capacity on 1 court) and higher pressure than Intermediate
      if (['2', '3'].includes(extra) && advBegCount >= 5 && advBegRatio > intRatio) {
        assigned['Advanced Beginner'].push(extra);
      } else if (['2', '3', '5'].includes(extra)) {
        // Court 2, 3, 5 are adjacent/near Intermediate courts (4, 5, 7, 8) - never send 2 or 3 to High Intermediate!
        assigned['Intermediate'].push(extra);
      } else if (extra === '6') {
        // NEVER give Court 6 to AdvBeg since AdvBeg has Court 1!
        if (assigned['Intermediate'] && !assigned['Intermediate'].includes('1')) {
          assigned['Intermediate'].push('6');
        } else {
          assigned['High Intermediate'].push('6');
        }
      } else if (extra === '9') {
        const highIntCount = effectiveCounts['High Intermediate'] || 0;
        const highIntCourtsLen = assigned['High Intermediate'] ? assigned['High Intermediate'].length : 0;
        const highIntRatio = highIntCount / Math.max(1, highIntCourtsLen);
        if (highIntRatio > intRatio) {
          assigned['High Intermediate'].push('9');
        } else {
          assigned['Intermediate'].push('9');
        }
      } else {
        assigned['High Intermediate'].push(extra);
      }
    }

    Object.keys(assigned).forEach(lvl => {
      assigned[lvl] = Array.from(new Set(assigned[lvl]))
        .sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999));
    });

    if (advMerged && assigned['High Intermediate']) {
      const advCourts = (assigned['Advanced'] || []).filter(c => !assigned['High Intermediate'].includes(c));
      if (advCourts.length > 0) {
        assigned['High Intermediate'] = Array.from(new Set([...assigned['High Intermediate'], ...advCourts]))
          .sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999));
      }
      assigned['Advanced'] = [...assigned['High Intermediate']];
    }
    if (advBegMerged && assigned['Intermediate']) {
      const advBegCourts = (assigned['Advanced Beginner'] || []).filter(c => !assigned['Intermediate'].includes(c));
      if (advBegCourts.length > 0) {
        assigned['Intermediate'] = Array.from(new Set([...assigned['Intermediate'], ...advBegCourts]))
          .sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999));
      }
      assigned['Advanced Beginner'] = [...assigned['Intermediate']];
    }

    return assigned;
  }

  // Evening 3, 4, 5, 6, 7, 8, 10 setup rule:
  // High Intermediate on 7, 8, 10, 11 (6, 7, 8, 10 is NEVER allowed)
  // Intermediate on 4, 5
  // Advanced Beginner on 3, 6
  const has34567810 = ['3', '4', '5', '6', '7', '8', '10'].every(c => cleanSet.has(c));
  if (has34567810) {
    const assigned = {
      'Advanced Beginner': ['3', '6'],
      'Intermediate': ['4', '5'],
      'High Intermediate': ['7', '8', '10', '11'],
      'Advanced': ['7', '8', '10', '11']
    };

    // Distribute any unassigned extra courts (e.g. 1, 2, 9, 12)
    const assignedFlat = new Set();
    Object.values(assigned).forEach(clist => clist.forEach(c => assignedFlat.add(c)));
    const unassigned = cleanCourts.filter(c => !assignedFlat.has(c));
    for (const extra of unassigned) {
      if (['1', '2'].includes(extra) && (effectiveCounts['Intermediate'] || 0) > assigned['Intermediate'].length * 4) {
        assigned['Intermediate'].push(extra);
      } else if (['9', '12'].includes(extra) && (effectiveCounts['High Intermediate'] || 0) > assigned['High Intermediate'].length * 4) {
        assigned['High Intermediate'].push(extra);
      } else if (extra === '2' && !assigned['Advanced Beginner'].includes('1')) {
        assigned['Advanced Beginner'].push('2');
      } else if (extra === '1') {
        // NEVER give Court 1 to Advanced Beginner because AdvBeg has Court 6!
        assigned['Intermediate'].push('1');
      } else {
        assigned['High Intermediate'].push(extra);
      }
    }

    Object.keys(assigned).forEach(lvl => {
      assigned[lvl] = Array.from(new Set(assigned[lvl]))
        .sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999));
    });

    if (advMerged && assigned['High Intermediate']) {
      const advCourts = (assigned['Advanced'] || []).filter(c => !assigned['High Intermediate'].includes(c));
      if (advCourts.length > 0) {
        assigned['High Intermediate'] = Array.from(new Set([...assigned['High Intermediate'], ...advCourts]))
          .sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999));
      }
      assigned['Advanced'] = [...assigned['High Intermediate']];
    }
    if (advBegMerged && assigned['Intermediate']) {
      const advBegCourts = (assigned['Advanced Beginner'] || []).filter(c => !assigned['Intermediate'].includes(c));
      if (advBegCourts.length > 0) {
        assigned['Intermediate'] = Array.from(new Set([...assigned['Intermediate'], ...advBegCourts]))
          .sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999));
      }
      assigned['Advanced Beginner'] = [...assigned['Intermediate']];
    }

    return assigned;
  }



  // Hamilton-Hare largest remainder apportionment
  const quotas = {};
  const floors = {};
  activeLevels.forEach(lvl => {
    quotas[lvl] = (effectiveCounts[lvl] / totalEffective) * totalCourts;
    floors[lvl] = Math.floor(quotas[lvl]);
  });

  const assignedSum = activeLevels.reduce((sum, lvl) => sum + floors[lvl], 0);
  const remainders = activeLevels.map(lvl => ({
    level: lvl,
    rem: quotas[lvl] - floors[lvl]
  })).sort((a, b) => b.rem - a.rem);

  for (let i = 0; i < (totalCourts - assignedSum); i++) {
    floors[remainders[i].level]++;
  }

  // Pod-aware court allocation
  const remainingCourts = [...cleanCourts];
  const assignedCourts = {};

  const levelPriority = ['Advanced Beginner', 'Intermediate', 'High Intermediate', 'Advanced'];
  const activeOrder = levelPriority.filter(lvl => (floors[lvl] || 0) > 0);
  Object.keys(floors).forEach(lvl => {
    if (floors[lvl] > 0 && !activeOrder.includes(lvl)) {
      activeOrder.push(lvl);
    }
  });

  activeOrder.forEach(lvl => {
    const needed = floors[lvl];
    const lvlCourts = [];
    const remSet = new Set(remainingCourts);

    // Level-specific preferred pods:
    // Advanced Beginner:
    // 1. 4-court pod around 3, 6, 9: 2, 3, 6, 9
    // 2. Bay 3 pair: 3 & 6 ("try to put 3&6 together")
    // 3. Bay 1 pair: 1 & 2
    if (lvl === 'Advanced Beginner') {
      if (needed >= 4 && ['2', '3', '6', '9'].every(c => remSet.has(c))) {
        lvlCourts.push('2', '3', '6', '9');
        ['2', '3', '6', '9'].forEach(c => remainingCourts.splice(remainingCourts.indexOf(c), 1));
      } else if (needed >= 2 && remSet.has('3') && remSet.has('6')) {
        lvlCourts.push('3', '6');
        ['3', '6'].forEach(c => remainingCourts.splice(remainingCourts.indexOf(c), 1));
      } else if (needed >= 2 && remSet.has('1') && remSet.has('2')) {
        lvlCourts.push('1', '2');
        ['1', '2'].forEach(c => remainingCourts.splice(remainingCourts.indexOf(c), 1));
      } else if (needed === 1) {
        if (remainingCourts.includes('1')) {
          lvlCourts.push('1');
          remainingCourts.splice(remainingCourts.indexOf('1'), 1);
        } else if (remainingCourts.includes('2') && remainingCourts.includes('6')) {
          // Prefer 2 so 3 & 6 can remain together for a 2-court tier
          lvlCourts.push('2');
          remainingCourts.splice(remainingCourts.indexOf('2'), 1);
        } else if (remainingCourts.includes('3')) {
          lvlCourts.push('3');
          remainingCourts.splice(remainingCourts.indexOf('3'), 1);
        } else if (remainingCourts.includes('2')) {
          lvlCourts.push('2');
          remainingCourts.splice(remainingCourts.indexOf('2'), 1);
        }
      }
    } else if (lvl === 'Intermediate') {
      // 1. 1, 2, 5 trio ("1,2,5 is another preferred combo")
      // 2. 4 & 5 pair ("4&5 together is good")
      // 3. 3 & 6 pair (if available and not taken)
      // 4. 1 & 2 pair
      if (needed >= 3 && remSet.has('1') && remSet.has('2') && remSet.has('5')) {
        lvlCourts.push('1', '2', '5');
        ['1', '2', '5'].forEach(c => remainingCourts.splice(remainingCourts.indexOf(c), 1));
      } else if (needed >= 2 && remSet.has('4') && remSet.has('5')) {
        lvlCourts.push('4', '5');
        ['4', '5'].forEach(c => remainingCourts.splice(remainingCourts.indexOf(c), 1));
      } else if (needed >= 2 && remSet.has('3') && remSet.has('6')) {
        lvlCourts.push('3', '6');
        ['3', '6'].forEach(c => remainingCourts.splice(remainingCourts.indexOf(c), 1));
      } else if (needed >= 2 && remSet.has('1') && remSet.has('2')) {
        lvlCourts.push('1', '2');
        ['1', '2'].forEach(c => remainingCourts.splice(remainingCourts.indexOf(c), 1));
      } else if (needed >= 2 && remSet.has('7') && remSet.has('8')) {
        lvlCourts.push('7', '8');
        ['7', '8'].forEach(c => remainingCourts.splice(remainingCourts.indexOf(c), 1));
      }
    } else if (lvl === 'High Intermediate' || lvl === 'Advanced') {
      // 1. 7, 8, 10, 11 (back pod)
      // 2. 10, 11, 12 (back pod trio)
      // 3. 10, 12 or 10, 11 or 7, 8 (back pod pairs)
      if (needed >= 4 && ['7', '8', '10', '11'].every(c => remSet.has(c))) {
        lvlCourts.push('7', '8', '10', '11');
        ['7', '8', '10', '11'].forEach(c => remainingCourts.splice(remainingCourts.indexOf(c), 1));
      } else if (needed >= 4 && ['2', '3', '6', '9'].every(c => remSet.has(c)) && !['10', '11'].some(c => remSet.has(c))) {
        lvlCourts.push('2', '3', '6', '9');
        ['2', '3', '6', '9'].forEach(c => remainingCourts.splice(remainingCourts.indexOf(c), 1));
      } else if (needed >= 3 && ['10', '11', '12'].every(c => remSet.has(c))) {
        lvlCourts.push('10', '11', '12');
        ['10', '11', '12'].forEach(c => remainingCourts.splice(remainingCourts.indexOf(c), 1));
      } else if (needed >= 2) {
        if (remSet.has('10') && remSet.has('12')) {
          lvlCourts.push('10', '12');
          ['10', '12'].forEach(c => remainingCourts.splice(remainingCourts.indexOf(c), 1));
        } else if (remSet.has('10') && remSet.has('11')) {
          lvlCourts.push('10', '11');
          ['10', '11'].forEach(c => remainingCourts.splice(remainingCourts.indexOf(c), 1));
        } else if (remSet.has('7') && remSet.has('8')) {
          lvlCourts.push('7', '8');
          ['7', '8'].forEach(c => remainingCourts.splice(remainingCourts.indexOf(c), 1));
        }
      }
    }

    // Fill any remainder from preferred list (with hard 1 & 6 disallowance)
    const prefList = PREFERRED_PODS[lvl] || [];
    for (const c of prefList) {
      const idx = remainingCourts.indexOf(c);
      if (idx !== -1 && lvlCourts.length < needed) {
        if ((c === '6' && lvlCourts.includes('1')) || (c === '1' && lvlCourts.includes('6'))) {
          continue;
        }
        lvlCourts.push(c);
        remainingCourts.splice(idx, 1);
      }
    }

    // Fill remaining slots from any available court (still obeying definitely not 1 & 6)
    let i = 0;
    while (lvlCourts.length < needed && i < remainingCourts.length) {
      const c = remainingCourts[i];
      if ((c === '6' && lvlCourts.includes('1')) || (c === '1' && lvlCourts.includes('6'))) {
        i++;
        continue;
      }
      lvlCourts.push(c);
      remainingCourts.splice(i, 1);
    }

    // If still short (only conflicting court remained), take whatever is left; post-processor will swap
    while (lvlCourts.length < needed && remainingCourts.length > 0) {
      lvlCourts.push(remainingCourts.shift());
    }

    lvlCourts.sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999));
    assignedCourts[lvl] = lvlCourts;
  });

  // Universal IPX rule 1: "definitely not 1&6"
  // Court 1 and Court 6 are at opposite ends of the facility. Break any 1&6 pairing by swapping.
  Object.keys(assignedCourts).forEach(lvl => {
    const clist = assignedCourts[lvl] || [];
    if (clist.includes('1') && clist.includes('6')) {
      let swapped = false;
      // Priority A: swap '6' to another group that has '3' so 3 & 6 are together
      for (const otherLvl of Object.keys(assignedCourts)) {
        const otherClist = assignedCourts[otherLvl];
        if (otherLvl !== lvl && otherClist.includes('3') && !otherClist.includes('1')) {
          const cand = otherClist.find(c => c !== '3');
          if (cand) {
            clist.splice(clist.indexOf('6'), 1);
            clist.push(cand);
            otherClist.splice(otherClist.indexOf(cand), 1);
            otherClist.push('6');
            swapped = true;
            break;
          }
        }
      }
      // Priority B: swap '6' with any other group not containing '1'
      if (!swapped) {
        for (const otherLvl of Object.keys(assignedCourts)) {
          const otherClist = assignedCourts[otherLvl];
          if (otherLvl !== lvl && !otherClist.includes('1')) {
            const sortedOther = [...otherClist].sort((a, b) => (a === '2' ? -1 : b === '2' ? 1 : ['4', '5'].includes(a) ? -1 : 1));
            if (sortedOther.length > 0) {
              const cand = sortedOther[0];
              clist.splice(clist.indexOf('6'), 1);
              clist.push(cand);
              otherClist.splice(otherClist.indexOf(cand), 1);
              otherClist.push('6');
              swapped = true;
              break;
            }
          }
        }
      }
      // Priority C: swap '1' with any other group not containing '6'
      if (!swapped) {
        for (const otherLvl of Object.keys(assignedCourts)) {
          const otherClist = assignedCourts[otherLvl];
          if (otherLvl !== lvl && !otherClist.includes('6')) {
            const sortedOther = [...otherClist].sort((a, b) => (a === '2' ? -1 : b === '2' ? 1 : ['4', '5'].includes(a) ? -1 : 1));
            if (sortedOther.length > 0) {
              const cand = sortedOther[0];
              clist.splice(clist.indexOf('1'), 1);
              clist.push(cand);
              otherClist.splice(otherClist.indexOf(cand), 1);
              otherClist.push('1');
              swapped = true;
              break;
            }
          }
        }
      }
    }
  });

  // Universal IPX rule 2: "try to put 3&6 together"
  // If Court 3 and Court 6 are separated across different groups, unite them if valid.
  const lvl3 = Object.keys(assignedCourts).find(lvl => (assignedCourts[lvl] || []).includes('3'));
  const lvl6 = Object.keys(assignedCourts).find(lvl => (assignedCourts[lvl] || []).includes('6'));
  if (lvl3 && lvl6 && lvl3 !== lvl6) {
    const c3List = assignedCourts[lvl3];
    const c6List = assignedCourts[lvl6];
    if (!c3List.includes('1') && c3List.length >= 2) {
      const cand = c3List.find(c => c !== '3' && !(c === '1' && c6List.includes('6')));
      if (cand) {
        c6List.splice(c6List.indexOf('6'), 1);
        c6List.push(cand);
        c3List.splice(c3List.indexOf(cand), 1);
        c3List.push('6');
      }
    } else if (!c6List.includes('1') && c6List.length >= 2) {
      const cand = c6List.find(c => c !== '6');
      if (cand) {
        c3List.splice(c3List.indexOf('3'), 1);
        c3List.push(cand);
        c6List.splice(c6List.indexOf(cand), 1);
        c6List.push('3');
      }
    }
  }

  // Universal IPX rule 3: 6, 7, 8, 10 group should NEVER be allowed!
  // Court 6 is in the front pod (near Court 3) and must never be grouped with back pod courts 7, 8, 10.
  Object.keys(assignedCourts).forEach(lvl => {
    const clist = assignedCourts[lvl] || [];
    const cSet = new Set(clist);
    if (['6', '7', '8', '10'].every(c => cSet.has(c)) || (cSet.has('6') && cSet.has('10') && (cSet.has('7') || cSet.has('8')))) {
      assignedCourts[lvl] = clist.filter(c => c !== '6');
      if (!assignedCourts[lvl].includes('11')) {
        assignedCourts[lvl].push('11');
      }
      if (assignedCourts['Advanced Beginner'] && !assignedCourts['Advanced Beginner'].includes('1') && !assignedCourts['Advanced Beginner'].includes('6')) {
        assignedCourts['Advanced Beginner'].push('6');
      } else if (assignedCourts['Intermediate'] && !assignedCourts['Intermediate'].includes('1') && !assignedCourts['Intermediate'].includes('6')) {
        assignedCourts['Intermediate'].push('6');
      }
    }
  });

  // Universal IPX rule 4: Never group 3, 6, 8, 9! For a 4-court group around 3, 6, 9, use 2, 3, 6, 9 instead.
  Object.keys(assignedCourts).forEach(lvl => {
    const clist = assignedCourts[lvl] || [];
    const cSet = new Set(clist);
    if (['3', '6', '8', '9'].every(c => cSet.has(c))) {
      for (const otherLvl of Object.keys(assignedCourts)) {
        if (otherLvl !== lvl && (assignedCourts[otherLvl] || []).includes('2')) {
          const idx8 = clist.indexOf('8');
          if (idx8 !== -1) clist.splice(idx8, 1);
          clist.push('2');
          const otherClist = assignedCourts[otherLvl];
          const idx2 = otherClist.indexOf('2');
          if (idx2 !== -1) otherClist.splice(idx2, 1);
          otherClist.push('8');
          clist.sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999));
          otherClist.sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999));
          break;
        }
      }
    }
  });

  Object.keys(assignedCourts).forEach(lvl => {
    assignedCourts[lvl] = Array.from(new Set(assignedCourts[lvl]))
      .sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999));
  });

  if (advMerged && assignedCourts['High Intermediate']) {
    const advCourts = (assignedCourts['Advanced'] || []).filter(c => !assignedCourts['High Intermediate'].includes(c));
    if (advCourts.length > 0) {
      assignedCourts['High Intermediate'] = Array.from(new Set([...assignedCourts['High Intermediate'], ...advCourts]))
        .sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999));
    }
    assignedCourts['Advanced'] = [...assignedCourts['High Intermediate']];
  }
  if (advBegMerged && assignedCourts['Intermediate']) {
    const advBegCourts = (assignedCourts['Advanced Beginner'] || []).filter(c => !assignedCourts['Intermediate'].includes(c));
    if (advBegCourts.length > 0) {
      assignedCourts['Intermediate'] = Array.from(new Set([...assignedCourts['Intermediate'], ...advBegCourts]))
        .sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999));
    }
    assignedCourts['Advanced Beginner'] = [...assignedCourts['Intermediate']];
  }

  return assignedCourts;
}

function matchesTierStrict(title, matchStr) {
  if (!matchStr) return true;
  const t = String(title || '').toLowerCase();
  const m = String(matchStr).toLowerCase().trim();

  if (m === 'high intermediate' || m === 'high int' || m === 'high intermediate+' || m === 'high int+') {
    return /\bhigh\s*intermediate\b/.test(t) || /\bhigh\s*int\b/.test(t) || /\bhigh\b/.test(t);
  }
  if (m === 'intermediate' || m === 'int' || m === 'intermediate+' || m === 'int+') {
    return (/\bintermediate\b/.test(t) || /\bint\b/.test(t)) && !/\bhigh\b/.test(t);
  }
  if (m === 'advanced beginner' || m === 'adv beg' || m === 'advbeg') {
    return /\b(advanced|adv)\s*beginner\b/.test(t) || /\badvbeg\b/.test(t);
  }
  if (m === 'novice / beginner' || m === 'novice/beginner' || m === 'novice' || m === 'beginner') {
    return /\bnovice\b/.test(t) || (/\bbeginner\b/.test(t) && !/\badv(?:anced)?\b/.test(t));
  }
  if (m === 'drilling' || m === 'drill') {
    return /\bdrill(?:ing)?\b/.test(t);
  }
  if (m === 'clinic' || m === 'clinics') {
    return /\bclinic[s]?\b/.test(t);
  }
  if (m === 'private / reserved' || m === 'private' || m === 'reserved') {
    return /\bprivate\b/.test(t) || /\breserved\b/.test(t);
  }
  if (m === 'closed' || m === 'off') {
    return /\bclosed\b/.test(t) || /\boff\b/.test(t);
  }
  if (m === 'advanced' || m === 'adv') {
    return (/\badvanced\b/.test(t) || /\badv\b/.test(t)) && !/\bbeginner\b/.test(t) && !/\bbeg\b/.test(t);
  }
  return new RegExp('\\b' + m.replace(/[+*?^$(){}|[\]\\]/g, '\\$&') + '\\b', 'i').test(t);
}

// Court Manager specials that post on the TV right sidebar (not main session cards).
// Clinic is a regular session card — only Private / Closed stay on the rail.
function classifyStatusRailTier(titleOrMatch) {
  const t = String(titleOrMatch || '').toLowerCase().trim();
  if (!t) return null;
  if (/\bclosed\b/.test(t) || /\boff\b/.test(t)) return 'closed';
  if (/\bprivate\b/.test(t) || /\breserved\b/.test(t)) return 'private';
  return null;
}

function isHighIntermediatePlusTitle(title) {
  const t = String(title || '');
  return /\bhigh\s*intermediate\s*\+/i.test(t) || /\bhigh\s*int\s*\+/i.test(t);
}

function isAdvancedLevelTitle(title) {
  const t = String(title || '').toLowerCase();
  if (/\bbeginner\b/.test(t) || /\bbeg\b/.test(t)) return false;
  if (/\bhigh\s*intermediate\b/.test(t) || /\bhigh\s*int\b/.test(t)) return false;
  return /\badvanced\b/.test(t) || /\badv\b/.test(t);
}

// Dynamic Tier Suffix Rules:
// - If there is no Advanced, then High Intermediate becomes High Intermediate+
// - If there is no Advanced nor High Intermediate, then Intermediate becomes Intermediate+
// - High Intermediate+ already includes Advanced players, so omit a separate Advanced card
function adjustTierTitlesWithPlus(sessionList) {
  if (!Array.isArray(sessionList) || sessionList.length === 0) return sessionList;

  const hasAdvanced = sessionList.some(s => isAdvancedLevelTitle(s.title));

  const hasHighInt = sessionList.some(s => {
    const t = String(s.title || '').toLowerCase();
    return /\bhigh\s*intermediate\b/.test(t) || /\bhigh\s*int\b/.test(t);
  });

  const titled = sessionList.map(s => {
    let title = s.title || '';

    // Rule 1: If there is no Advanced, High Intermediate becomes High Intermediate+
    if (!hasAdvanced && (/\bhigh\s*intermediate\b/i.test(title) || /\bhigh\s*int\b/i.test(title))) {
      if (!title.includes('+')) {
        title = title.replace(/\b(High\s*Intermediate|High\s*Int)\b/i, m => m + '+');
      }
    }
    // Rule 2: If there is no Advanced nor High Intermediate, Intermediate becomes Intermediate+
    else if (!hasAdvanced && !hasHighInt && /\bintermediate\b/i.test(title) && !/\bhigh\b/i.test(title)) {
      if (!title.includes('+')) {
        title = title.replace(/\b(Intermediate|Int)\b/i, m => m + '+');
      }
    }

    return { ...s, title };
  });

  const hasHighIntPlus = titled.some(s => isHighIntermediatePlusTitle(s.title));
  if (!hasHighIntPlus) return titled;
  return titled.filter(s => !isAdvancedLevelTitle(s.title));
}

function applyCourtOverrides(eventMap, overridesList, currentMinutes) {
  if (!Array.isArray(overridesList) || overridesList.length === 0) return;

  const todayIso = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

  const parseMinutes = (val) => {
    if (!val) return 0;
    const parts = String(val).trim().split(':').map(Number);
    return (parts[0] || 0) * 60 + (parts[1] || 0);
  };

  const activeOverrides = overridesList.filter(ov => {
    if (ov.date && ov.date !== todayIso) return false;
    const sMin = parseMinutes(ov.start);
    let eMin = parseMinutes(ov.end);
    // If end time is not provided, default to at most 2 hours after start, NEVER entire day!
    if (eMin === 0) eMin = sMin > 0 ? (sMin + 120) : (24 * 60);
    return currentMinutes >= sMin && currentMinutes < eMin;
  });

  activeOverrides.forEach(ov => {
    if (Array.isArray(ov.courts) && ov.courts.length > 0) {
      let matchedAny = false;
      Object.values(eventMap).forEach(ev => {
        if (!ov.match || matchesTierStrict(ev.title, ov.match)) {
          ev.courts = new Set(ov.courts.map(String).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)));
          matchedAny = true;
        }
      });

      // If staff assigned courts to a tier with no registered players / matching event,
      // synthesize a session so TV/rosters/tablets still show those courts.
      // Private / Closed post on the right sidebar instead of session cards.
      // Clinic synthesizes as a regular session card.
      if (!matchedAny && ov.match && !classifyStatusRailTier(ov.match)) {
        const cleanMatch = ov.match.toLowerCase().trim();
        const displayTitles = {
          'advanced': 'Advanced',
          'adv': 'Advanced',
          'high intermediate': 'High Intermediate',
          'high intermediate+': 'High Intermediate',
          'high int': 'High Intermediate',
          'high int+': 'High Intermediate',
          'intermediate': 'Intermediate',
          'intermediate+': 'Intermediate',
          'int': 'Intermediate',
          'int+': 'Intermediate',
          'advanced beginner': 'Advanced Beginner',
          'adv beg': 'Advanced Beginner',
          'advbeg': 'Advanced Beginner',
          'novice / beginner': 'Novice / Beginner',
          'novice/beginner': 'Novice / Beginner',
          'novice': 'Novice / Beginner',
          'beginner': 'Novice / Beginner',
          'drilling': 'Drilling',
          'drill': 'Drilling',
          'clinic': 'Clinic',
          'clinics': 'Clinic'
        };
        const displayTitle = displayTitles[cleanMatch] || ov.match.trim();
        if (displayTitle) {
          const sMin = parseMinutes(ov.start);
          let eMin = parseMinutes(ov.end);
          if (eMin === 0) eMin = sMin > 0 ? (sMin + 120) : (24 * 60);

          const sHour = Math.floor(sMin / 60);
          const sMinute = sMin % 60;
          const eHour = Math.floor(eMin / 60) % 24;
          const eMinute = eMin % 60;
          const startIso = `${todayIso}T${sHour < 10 ? '0' : ''}${sHour}:${sMinute < 10 ? '0' : ''}${sMinute}:00`;
          const endIso = `${todayIso}T${eHour < 10 ? '0' : ''}${eHour}:${eMinute < 10 ? '0' : ''}${eMinute}:00`;

          const key = `override_${cleanMatch.replace(/[^a-z0-9]+/g, '_')}`;
          eventMap[key] = {
            title: displayTitle,
            courts: new Set(ov.courts.map(String).sort((a, b) => parseInt(a, 10) - parseInt(b, 10))),
            startTime: startIso,
            endTime: endIso,
            queueText: '',
            players: new Map()
          };
        }
      }
    }
  });
}

function formatTime(isoString, isEndTime) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if ((isEndTime || isEndTime === undefined) && ((d && d.getHours() === 23 && d.getMinutes() === 59) || /23:59|11:59\s*pm/i.test(String(isoString || '')))) {
    return '1:00 AM';
  }
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
}

function formatTimeWindow(startIso, endIso) {
  if (!startIso || !endIso) return '';
  const t1 = formatTime(startIso, false);
  const t2 = formatTime(endIso, true);
  const parts1 = t1.split(' ');
  const parts2 = t2.split(' ');
  if (parts1.length === 2 && parts2.length === 2 && parts1[1] === parts2[1]) {
    return parts1[0] + ' – ' + t2;
  }
  return t1 + ' – ' + t2;
}

if (isCycling) {
  setInterval(() => {
    cycleIndex++;
    const now = new Date();
    const baseDate = explicitTargetDate ? new Date(explicitTargetDate) : now;
    const targetTime = new Date(baseDate.getTime() + (urlParams.has('time') && !urlParams.has('ahead') ? 0 : lookaheadMinutes * 60 * 1000));
    applyDynamicTheme(targetTime);
  }, cycleSeconds * 1000);
}
