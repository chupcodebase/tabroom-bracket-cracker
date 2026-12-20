// ==UserScript==
// @name         Tabroom Bracket Cracker
// @namespace    https://tabroom.com/
// @version      0.18.0
// @description  Reconstruct seed lists, elimination brackets, and likely paths from published Tabroom results.
// @author       OpenAI Codex
// @match        https://www.tabroom.com/index/tourn/*
// @match        https://tabroom.com/index/tourn/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  const APP_ID = 'tbc-root';
  const BUTTON_ID = 'tbc-launch';
  const VERSION = '0.18.0';
  const DEFAULT_MAX_REPORTS = 20;
  // Tabroom lets each tournament choose its own ordered tiebreak set. These
  // profiles were reconstructed from public prelim ballots, then checked
  // against the published seeds only after the predictions were frozen.
  const PROFILES = {
    '36222:340253': { name: 'Harvard National 2026 VLD', qualifiers: 89, keys: ['wins', 'pts1', 'pts2', 'pts', 'osd', 'random'] },
    '40089:381562': { name: 'JW Patterson 2026 VLD', keys: ['wins', 'pts1', 'pts2', 'pts', 'osd', 'random'] },
    '39489:376882': { name: 'Laird Lewis 2026 VLD', keys: ['wins', 'pts1', 'pts2', 'pts', 'osd', 'random'] },
    '40700:390335': { name: 'Beehive Bonanza 2026 LD', keys: ['wins', 'pts1', 'pts2', 'pts', 'opw', 'z2', 'random'] },
    '38284:363926': { name: 'Harvard Westlake 2026 VLD', keys: ['wins', 'pts1', 'pts2', 'pts', 'osd', 'random'] },
    '38525:366250': { name: 'Jean Ward 2026 Open LD', keys: ['wins', 'opw', 'pts'] },
    '40192:382418': { name: 'Greenhill 2026 LD (reconstructed)', keys: ['wins', 'pts1', 'osd', 'pts', 'random'] },
    '41249:392766': { name: 'Nano Nagle 2026 LD', keys: ['wins', 'pts1', 'pts2', 'pts', 'osd', 'random'] },
    '40918:389096': { name: 'Mid America Cup 2026 LD', keys: ['wins', 'pts1', 'pts2', 'pts', 'osd', 'random'] },
    '40242:382743': { name: 'Heart of Texas 2026 VLD', keys: ['wins', 'pts1', 'pts', 'pts2', 'z1'] },
    '39028:372387': { name: 'NYC Invitational 2026 LD', keys: ['wins', 'pts1', 'pts2', 'pts', 'opw', 'z1', 'random'] },
    '38436:365144': { name: 'Yale 2026 VLD', keys: ['wins', 'pts1', 'pts', 'osd', 'z1', 'random'] },
    '39477:386203': { name: 'Grapevine 2026 VLD', qualifiers: 36, keys: ['wins', 'pts1', 'pts2', 'pts', 'opw', 'z2', 'random'] },
    '40313:383405': { name: 'UKSO 2026 LD', qualifiers: 80, warning: 'The public-ballot reconstruction still swaps published seeds 66–67; missing-score judge adjustment is unresolved.', keys: ['wins', 'pts1', 'z1', 'osd', 'random'] },
    '40342:383704': { name: 'Loyola 2026 VLD', qualifiers: 48, keys: ['wins', 'pts1', 'osd', 'pts', 'opw', 'z1'] }
  };
  const FALLBACK_PROFILE = { name: 'Common LD points profile', keys: ['wins', 'pts1', 'pts2', 'pts', 'opw', 'z1', 'random'], inferred: true };
  const ROUND_NAMES = {
    2: 'Final (2)', 4: 'Semi (4)', 8: 'Quar (8)', 16: 'Octo (16)',
    32: 'Doub (32)', 64: 'Trip (64)', 128: 'Round of 128'
  };
  const TABROOM_64_ORDER = [
    1,64,33,32,17,48,16,49,9,56,41,24,25,40,8,57,
    5,60,37,28,21,44,12,53,13,52,45,20,29,36,4,61,
    3,62,35,30,19,46,14,51,11,54,43,22,27,38,6,59,
    7,58,39,26,23,42,10,55,15,50,47,18,31,34,2,63
  ];

  const clean = (value) => String(value ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const key = (value) => clean(value).toLowerCase().replace(/[^a-z0-9]/g, '');
  const escapeHtml = (value) => clean(value).replace(/[&<>'"]/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  })[char]);
  const asNumber = (value) => {
    const text = clean(value).replace(/,/g, '');
    if (!text || !/^-?\d+(?:\.\d+)?%?$/.test(text)) return null;
    const number = Number.parseFloat(text);
    return text.endsWith('%') ? number / 100 : number;
  };
  const isPowerOfTwo = (number) => number > 0 && (number & (number - 1)) === 0;
  const nextPowerOfTwo = (number) => {
    let result = 1;
    while (result < number) result *= 2;
    return result;
  };
  const previousPowerOfTwo = (number) => {
    let result = 1;
    while (result * 2 <= number) result *= 2;
    return result;
  };
  const inferBreakSize = (entryCount) => {
    if (entryCount <= 4) return Math.max(2, previousPowerOfTwo(entryCount));
    // A half-field break is a better default than breaking the whole field.
    // The user can always override this in the overlay.
    return Math.min(64, previousPowerOfTwo(Math.floor(entryCount / 2)));
  };
  const seedOrder = (size) => {
    if (!isPowerOfTwo(size) || size < 2) throw new Error('Bracket size must be a power of two.');
    // Tabroom's published Triple Octofinals layout has a legacy 64-slot order.
    if (size === 64) return [...TABROOM_64_ORDER];
    let order = [1, 2];
    while (order.length < size) {
      const sum = order.length * 2 + 1;
      // Tabroom alternates the printed orientation of every other pairing.
      // This preserves standard seeding while matching its bracket top-to-bottom.
      order = order.flatMap((seed, index) => index % 2 === 0
        ? [seed, sum - seed]
        : [sum - seed, seed]);
    }
    return order;
  };
  const roundName = (fieldSize) => ROUND_NAMES[fieldSize] || `Round of ${fieldSize}`;

  function inferWinningRecordBreak(entries) {
    const complete = entries.filter((entry) => Number.isInteger(entry.wins) && Number.isInteger(entry.losses));
    const roundCounts = new Map();
    for (const entry of complete) {
      const rounds = entry.wins + entry.losses;
      if (rounds >= 2 && rounds % 2 === 0) roundCounts.set(rounds, (roundCounts.get(rounds) || 0) + 1);
    }
    let rounds = [...roundCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    // Ranked-list pages often publish wins but omit losses. An undefeated entry
    // still exposes the number of prelim rounds (for example, 6 wins => 6 rounds).
    if (!rounds) {
      const maximumWins = Math.max(...entries.map((entry) => entry.wins ?? -1));
      if (maximumWins >= 2 && maximumWins % 2 === 0) rounds = maximumWins;
    }
    if (!rounds) return null;
    const cutoffWins = rounds / 2 + 1;
    const firstEvenRecord = entries.findIndex((entry) => entry.wins === rounds / 2 &&
      (entry.losses === null || entry.losses === rounds / 2));
    if (firstEvenRecord < 2) return null;
    const qualifiers = entries.slice(0, firstEvenRecord);
    if (!qualifiers.every((entry) => entry.wins === null || entry.wins >= cutoffWins)) return null;
    return { size: firstEvenRecord, label: `${cutoffWins}–${rounds - cutoffWins}+` };
  }

  function extractIds(url = location.href, doc = document) {
    const parsed = new URL(url, location.origin);
    const ids = {
      tournId: parsed.searchParams.get('tourn_id'),
      eventId: parsed.searchParams.get('event_id') || clean(doc.querySelector?.('select#eventSelector option:checked, select[name=event_id] option:checked')?.value) || null,
      resultId: parsed.searchParams.get('result_id')
    };
    if (!ids.tournId || !ids.eventId) {
      for (const anchor of doc.querySelectorAll('a[href]')) {
        let candidate;
        try { candidate = new URL(anchor.href, location.origin); } catch { continue; }
        ids.tournId ||= candidate.searchParams.get('tourn_id');
        ids.eventId ||= candidate.searchParams.get('event_id');
        if (ids.tournId && ids.eventId) break;
      }
    }
    return ids;
  }

  function tableTitle(table) {
    const pieces = [];
    if (table.caption) pieces.push(clean(table.caption.textContent));
    let node = table.previousElementSibling;
    let checks = 0;
    while (node && checks < 4) {
      const text = clean(node.textContent);
      if (text && text.length < 240) pieces.unshift(text);
      node = node.previousElementSibling;
      checks += 1;
    }
    return clean(pieces.join(' — '));
  }

  function headerInfo(cell, index) {
    const label = clean(cell.getAttribute('data-text') || cell.textContent) || `Column ${index + 1}`;
    const description = clean(cell.getAttribute('title'));
    const normalized = key(label);
    return {
      label,
      normalized,
      description,
      descending: /descending|high(?:er)?\s+(?:is\s+)?better/i.test(description),
      ascending: /ascending|low(?:er)?\s+(?:is\s+)?better/i.test(description)
    };
  }

  function classifyColumns(headers) {
    const find = (...patterns) => headers.findIndex((header) => patterns.some((pattern) => pattern.test(header.normalized)));
    return {
      seed: find(/^(seed|rank|place|prelimseed|prelimrank)$/),
      wins: find(/^wins?$/, /^winloss$/, /^record$/, /^wl$/),
      ballots: find(/^ballots?$/, /^ballotwins?$/),
      code: find(/^code$/, /^entry$/, /^entrycode$/, /^team$/),
      name: find(/^name$/, /^entryname$/, /^competitor$/, /^students?$/),
      first: find(/^first$/, /^firstname$/),
      last: find(/^last$/, /^lastname$/),
      school: find(/^school$/, /^chapter$/)
    };
  }

  function parseRecord(text) {
    const match = clean(text).match(/\b(\d+)\s*[-–]\s*(\d+)\b/);
    return match ? { wins: Number(match[1]), losses: Number(match[2]) } : null;
  }

  function entryIdentity(row, columns) {
    const code = columns.code >= 0 ? row.cells[columns.code] : '';
    const name = columns.name >= 0 ? row.cells[columns.name] : clean(`${columns.first >= 0 ? row.cells[columns.first] : ''} ${columns.last >= 0 ? row.cells[columns.last] : ''}`);
    const school = columns.school >= 0 ? row.cells[columns.school] : '';
    const label = clean(code || name || school);
    return { code: clean(code), name: clean(name), school: clean(school), label };
  }

  function parseTable(table, pageUrl, tableIndex, speakerAwards = false) {
    const headerRow = table.querySelector('thead tr') || table.querySelector('tr');
    if (!headerRow) return null;
    const headers = [...headerRow.querySelectorAll('th,td')].map(headerInfo);
    if (headers.length < 2) return null;
    const columns = classifyColumns(headers);
    const bodyRows = table.tBodies.length ? [...table.tBodies].flatMap((body) => [...body.rows]) : [...table.rows].slice(1);
    const rows = bodyRows.map((tr, rowIndex) => ({
      rowIndex,
      cells: [...tr.cells].map((cell) => clean(cell.getAttribute('data-text') || cell.textContent)),
      entryId: (() => {
        const href = tr.querySelector('a[href*="entry_id="]')?.href;
        if (!href) return null;
        try { return new URL(href, pageUrl).searchParams.get('entry_id'); } catch { return null; }
      })()
    })).filter((row) => row.cells.some(Boolean));
    const title = tableTitle(table);
    const titleKey = key(title);
    const identityPresent = columns.code >= 0 || columns.name >= 0 || columns.first >= 0 || columns.last >= 0;
    const rankingSignal = columns.seed >= 0 || columns.wins >= 0 || /prelim|seed|standing|record|cume/.test(titleKey);
    if (!identityPresent || (!rankingSignal && !speakerAwards) || rows.length < (speakerAwards ? 1 : 2)) return null;

    const isSpeakerReport = speakerAwards || (columns.first >= 0 || columns.last >= 0) && /speaker|pts|point/.test(`${titleKey} ${headers.map((header) => header.normalized).join(' ')}`);
    const entries = rows.map((row) => {
      const identity = entryIdentity(row, columns);
      const metrics = {};
      headers.forEach((header, index) => {
        if (![columns.code, columns.name, columns.first, columns.last, columns.school].includes(index)) {
          metrics[header.label] = row.cells[index] ?? '';
        }
      });
      const record = columns.wins >= 0 ? parseRecord(row.cells[columns.wins]) : null;
      const seedNumber = columns.seed >= 0 ? asNumber(row.cells[columns.seed]) : null;
      const winsNumber = columns.wins >= 0 ? (record?.wins ?? asNumber(row.cells[columns.wins])) : null;
      return {
        ...identity,
        entryId: row.entryId,
        sourceOrder: row.rowIndex + 1,
        awardPlace: speakerAwards ? seedNumber : null,
        publishedSeed: !isSpeakerReport && /seed|prelim|rank|standing/.test(titleKey) && Number.isInteger(seedNumber) && seedNumber > 0 ? seedNumber : null,
        wins: winsNumber,
        losses: record?.losses ?? null,
        ballots: columns.ballots >= 0 ? asNumber(row.cells[columns.ballots]) : null,
        metrics
      };
    }).filter((entry) => entry.label);

    if (entries.length < (speakerAwards ? 1 : 2)) return null;
    let score = entries.length;
    if (columns.seed >= 0 && !isSpeakerReport) score += 100;
    if (/seed|prelimseed/.test(titleKey)) score += 90;
    if (/prelim|record|standing|cume/.test(titleKey)) score += 45;
    if (headers.length > 5) score += 20;
    if (columns.wins >= 0) score += 20;
    if (columns.ballots >= 0) score += 10;
    return { title: title || `Table ${tableIndex + 1}`, headers, columns, entries, pageUrl, score, isSpeakerReport };
  }

  function parseResultDocument(doc, pageUrl = location.href) {
    return [...doc.querySelectorAll('table')]
      .map((table, index) => parseTable(table, pageUrl, index))
      .filter(Boolean);
  }

  function prelimRoundNumber(text) {
    const normalized = clean(text);
    if (/\b(?:finals?|semi\w*|quarter\w*|quar|oct\w*|doubles?|doubs?|dbls?|triples?|trips?|quads?|elims?|elimination|runoff)\b/i.test(normalized)) return null;
    const match = normalized.match(/\b(?:prelims?(?:inary)?(?:\s+round)?|round|rd|r)\s*[.#:\-–]?\s*(\d+|[ivx]+)\b/i);
    if (!match) return null;
    let number;
    if (/^\d+$/.test(match[1])) number = Number(match[1]);
    else {
      const roman = match[1].toUpperCase();
      const canonical = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX'];
      number = canonical.indexOf(roman) + 1;
    }
    return Number.isInteger(number) && number > 0 && number <= 20 ? number : null;
  }

  function parseRoundResultDocument(doc, pageUrl = location.href, label = '') {
    // Only inspect headings belonging to this page, never sidebar links to
    // other rounds. Prefer the actual result heading over the navigation label.
    const headings = [...doc.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((heading) => clean(heading.textContent));
    const resultHeading = headings.find((text) => /\bresults?\b/i.test(text) && prelimRoundNumber(text) !== null);
    const roundNumber = prelimRoundNumber(resultHeading || label);
    if (roundNumber === null) return [];
    const results = [];
    for (const table of doc.querySelectorAll('table')) {
      const headerRow = table.querySelector('thead tr') || table.querySelector('tr');
      if (!headerRow) continue;
      const headers = [...headerRow.cells].map((cell) => key(cell.getAttribute('data-text') || cell.textContent));
      const index = (...names) => headers.findIndex((header) => names.includes(header));
      const aff = index('aff', 'affirmative');
      const neg = index('neg', 'negative');
      const judge = index('judge');
      const win = index('win', 'winner');
      const affPoints = index('affpoints', 'affirmativepoints');
      const negPoints = index('negpoints', 'negativepoints');
      if ([aff, neg, judge, win, affPoints, negPoints].some((value) => value < 0)) continue;
      const rows = table.tBodies.length ? [...table.tBodies].flatMap((body) => [...body.rows]) : [...table.rows].slice(1);
      for (const row of rows) {
        const cells = [...row.cells];
        const codeAt = (column) => clean(cells[column]?.querySelector('a')?.textContent || cells[column]?.getAttribute('data-text') || cells[column]?.textContent);
        const affCode = codeAt(aff);
        const negCode = codeAt(neg);
        if (!affCode || !negCode) continue;
        const numericOrZero = (column) => asNumber(clean(cells[column]?.getAttribute('data-text') || cells[column]?.textContent)) ?? 0;
        results.push({
          round: roundNumber,
          affCode,
          negCode,
          judge: clean(cells[judge]?.textContent),
          winner: clean(cells[win]?.textContent),
          affPoints: numericOrZero(affPoints),
          negPoints: numericOrZero(negPoints)
        });
      }
    }
    return results;
  }

  function detectPublishedBracket(doc) {
    for (const table of doc.querySelectorAll('table')) {
      const headers = [...table.querySelectorAll('thead th, tr:first-child th, tr:first-child td')]
        .map((cell) => clean(cell.textContent));
      if (!headers.some((header) => /(?:trip|doub|octo|quar|semi|final).*\(\d+\)/i.test(header))) continue;
      const firstRoundHeader = headers.find((header) => /(?:trip|doub|octo|quar|semi|final).*\(\d+\)/i.test(header));
      const bracketSize = Number(firstRoundHeader?.match(/\((\d+)\)/)?.[1]);
      const seeds = [...table.querySelectorAll('tr')].flatMap((row) => {
        const firstCell = row.cells?.[0];
        const match = clean(firstCell?.textContent).match(/^(\d+)\s*[.:]?/);
        return match ? [Number(match[1])] : [];
      });
      if (seeds.length >= 2) return {
        qualifierCount: Math.max(...seeds),
        bracketSize: isPowerOfTwo(bracketSize) ? bracketSize : nextPowerOfTwo(Math.max(...seeds))
      };
    }
    return null;
  }
  const detectPublishedBreakSize = (doc) => detectPublishedBracket(doc)?.qualifierCount || null;

  function discoverUrls(doc, ids) {
    const scored = new Map();
    const add = (url, score, label = '') => {
      let parsed;
      try { parsed = new URL(url, location.origin); } catch { return; }
      if (parsed.origin !== location.origin || !/^\/index\/tourn\/results\//.test(parsed.pathname)) return;
      if (ids.tournId && parsed.searchParams.get('tourn_id') !== ids.tournId) return;
      const linkedEvent = parsed.searchParams.get('event_id');
      if (ids.eventId && linkedEvent && linkedEvent !== ids.eventId) return;
      const href = parsed.href;
      const current = scored.get(href);
      if (!current || current.score < score) scored.set(href, { href, score, label });
    };
    const currentUrl = new URL(location.href);
    if (/\/ranked_list\.mhtml$/i.test(currentUrl.pathname)) add(location.href, 1000, 'Prelim Records');
    for (const anchor of doc.querySelectorAll('a[href]')) {
      const label = clean(anchor.textContent);
      let linked;
      try { linked = new URL(anchor.href, location.origin); } catch { continue; }
      // A cracker must not use the answer. Published seeds and brackets are
      // deliberately excluded from every calculation fetch.
      if (/prelim.*seed|seed.*prelim|bracket/i.test(label) || /bracket\.mhtml/i.test(linked.pathname)) continue;
      let score = 5;
      if (/\/round_results\.mhtml$/i.test(linked.pathname)) {
        if (/\b(?:finals?|semi\w*|quarter\w*|quar|oct\w*|doubles?|doubs?|dbls?|triples?|trips?|quads?|elims?|elimination|runoff)\b/i.test(label)) continue;
        // Unknown labels are still fetched so the page heading can identify
        // them; they cannot silently disappear behind generic reports.
        score = prelimRoundNumber(label) !== null ? 170 : 165;
      }
      else if (/\/event_results\.mhtml$/i.test(linked.pathname) && /^speaker awards?$/i.test(label)) score = 130;
      else if (/\/ranked_list\.mhtml$/i.test(linked.pathname) && /\bprelim\s+records?\b/i.test(label)) score = 120;
      else continue;
      add(anchor.href, score, label);
    }
    if (ids.eventId && ids.tournId) {
      add(`/index/tourn/results/ranked_list.mhtml?event_id=${encodeURIComponent(ids.eventId)}&tourn_id=${encodeURIComponent(ids.tournId)}`, 150, 'Entries by Prelim Record');
    }
    return [...scored.values()].sort((a, b) => b.score - a.score).slice(0, DEFAULT_MAX_REPORTS);
  }

  async function fetchDocument(url) {
    const target = new URL(url, location.href);
    if (target.origin !== location.origin || !/^\/index\/tourn\/(?:results|postings)\//.test(target.pathname)) {
      throw new Error('Only same-origin Tabroom results and postings are supported.');
    }
    if (target.href === location.href) return document;
    const response = await fetch(target.href, { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    if (/LOG IN TO TABROOM|must now log in to access/i.test(text)) throw new Error('Login required');
    return new DOMParser().parseFromString(text, 'text/html');
  }

  function identityKey(entry) {
    if (entry.entryId) return `id:${entry.entryId}`;
    if (entry.code) return `code:${key(entry.code)}`;
    return `name:${key(entry.name)}:${key(entry.school)}`;
  }

  function visibleTieSignature(entry, report) {
    const excluded = new Set(['seed', 'rank', 'place', 'random', 'rand']);
    const values = [];
    if (entry.wins !== null) values.push(`wins:${entry.wins}`);
    if (entry.ballots !== null) values.push(`ballots:${entry.ballots}`);
    for (const header of report.headers) {
      if (excluded.has(header.normalized) || report.columns.code === report.headers.indexOf(header) ||
          report.columns.name === report.headers.indexOf(header) || report.columns.school === report.headers.indexOf(header)) continue;
      const value = entry.metrics[header.label];
      if (clean(value)) values.push(`${header.normalized}:${clean(value)}`);
    }
    return values.join('|');
  }

  function scoreSummaryFromRecord(doc, expectedRounds = null) {
    const table = [...doc.querySelectorAll('table')].find((candidate) => {
      const headers = [...candidate.querySelectorAll('thead th')].map((cell) => key(cell.textContent));
      return headers.includes('round') && headers.includes('result') && headers.includes('scores');
    });
    if (!table) return null;
    const headers = [...table.querySelectorAll('thead th')].map((cell) => key(cell.textContent));
    const roundColumn = headers.indexOf('round');
    const resultColumn = headers.indexOf('result');
    const scoreColumn = headers.indexOf('scores');
    const opponentColumn = headers.findIndex((header) => /^opp/.test(header));
    const rows = [...table.querySelectorAll('tbody tr')].map((row) => [...row.cells].map((cell) => clean(cell.textContent)));
    const prelims = rows.filter((row) => /(?:round|rd)\s*\d+/i.test(row[roundColumn] || '') && /^[WLT]/i.test(row[resultColumn] || ''));
    const scores = prelims.flatMap((row) => (row[scoreColumn] || '').match(/\d+(?:\.\d+)?/g) || []).map(Number).filter(Number.isFinite);
    if (!scores.length) return null;
    const sorted = [...scores].sort((a, b) => a - b);
    const trim = (count) => sorted.length > count * 2 ? sorted.slice(count, sorted.length - count) : [];
    const sum = (values) => values.reduce((total, value) => total + value, 0);
    const incomplete = expectedRounds && scores.length < expectedRounds;
    return {
      wins: prelims.filter((row) => /^W/i.test(row[resultColumn])).length,
      losses: prelims.filter((row) => /^L/i.test(row[resultColumn])).length,
      metrics: {
        'Pts -1HL': !incomplete && trim(1).length ? sum(trim(1)).toFixed(2) : '',
        'Pts -2HL': !incomplete && trim(2).length ? sum(trim(2)).toFixed(2) : '',
        Pts: !incomplete ? sum(scores).toFixed(2) : '',
        Ballots: prelims.map((row) => `${row[resultColumn]}${row[scoreColumn]}`).join(','),
        Opponents: opponentColumn >= 0 ? prelims.map((row) => row[opponentColumn]).join(' · ') : '',
        'Record note': incomplete ? `Only ${scores.length} scored rounds were published; a bye/forfeit adjustment may be hidden.` : ''
      },
      incomplete
    };
  }

  async function enrichMissingTiebreaks(reports, ids) {
    const base = [...reports].filter((report) => report.columns.wins >= 0 && report.entries.length > 4)
      .sort((a, b) => b.entries.length - a.entries.length)[0];
    if (!base || !ids.tournId) return null;
    const expectedRounds = Math.max(...base.entries.map((entry) => entry.wins ?? 0));
    const orderedByWins = [...base.entries].sort((a, b) => (b.wins ?? -1) - (a.wins ?? -1) || a.sourceOrder - b.sourceOrder);

    const knownMetricCodes = new Set(reports.filter((report) => report.isSpeakerReport)
      .flatMap((report) => report.entries.filter((entry) => clean(entry.metrics['Pts -1HL'])).map((entry) => key(entry.code))));
    const targets = orderedByWins.filter((entry) => entry.entryId && !knownMetricCodes.has(key(entry.code)));
    if (!targets.length) return null;
    const enriched = [];
    let cursor = 0;
    const worker = async () => {
      while (cursor < targets.length) {
        const entry = targets[cursor++];
        const url = `${location.origin}/index/tourn/postings/entry_record.mhtml?tourn_id=${encodeURIComponent(ids.tournId)}&entry_id=${encodeURIComponent(entry.entryId)}`;
        try {
          const doc = await fetchDocument(url);
          const summary = scoreSummaryFromRecord(doc, expectedRounds);
          if (summary) enriched.push({ ...entry, ...summary, metrics: { ...entry.metrics, ...summary.metrics } });
        } catch { /* An unavailable entry record simply remains uncertain. */ }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, targets.length) }, worker));
    if (!enriched.length) return null;
    return {
      title: 'Derived from published entry round records',
      headers: ['Wins', 'Code', 'Name', 'School', 'Pts -1HL', 'Pts -2HL', 'Pts', 'Ballots'].map((label) => ({
        label, normalized: key(label), description: /Pts/.test(label) ? 'Derived from published prelim scores (Descending)' : '', descending: /Wins|Pts/.test(label), ascending: false
      })),
      columns: { wins: 0, code: 1, name: 2, school: 3, first: -1, last: -1, seed: -1, ballots: 7 },
      entries: enriched,
      pageUrl: location.href,
      score: 70,
      isSpeakerReport: true,
      derived: true
    };
  }

  const sum = (values) => values.reduce((total, value) => total + value, 0);
  const sampleStats = (values) => {
    const usable = values.filter((value) => Number.isFinite(value) && value > 0);
    if (!usable.length) return { mean: 0, sd: 0 };
    const mean = sum(usable) / usable.length;
    const variance = usable.length > 1 ? sum(usable.map((value) => (value - mean) ** 2)) / (usable.length - 1) : 0;
    return { mean, sd: Math.sqrt(variance) };
  };
  const metricNumber = (entry, canonical) => {
    if (Number.isFinite(entry._numericMetrics?.[canonical])) return entry._numericMetrics[canonical];
    const aliases = {
      pts1: [/^pts1hl$/, /^ptspm1hl$/], pts2: [/^pts2hl$/, /^ptspm2hl$/], pts: [/^pts$/, /^ptspm$/],
      opw: [/^opw$/, /^opwpm$/], z1: [/^z1$/, /^z1pm$/], z2: [/^z2$/, /^z2pm$/], osd: [/^osd$/, /^osdpm$/]
    }[canonical] || [];
    for (const [label, value] of Object.entries(entry.metrics || {})) {
      if (aliases.some((pattern) => pattern.test(key(label)))) return asNumber(value);
    }
    return null;
  };
  const setMetric = (entry, label, value) => {
    if (Number.isFinite(value)) {
      entry.metrics[label] = value.toFixed(2);
      const canonical = { 'Pts -1HL': 'pts1', 'Pts -2HL': 'pts2', Pts: 'pts', Z1: 'z1', OpW: 'opw', OSd: 'osd' }[label];
      if (canonical) {
        entry._numericMetrics ||= {};
        entry._numericMetrics[canonical] = Math.round(value * 1e9) / 1e9;
      }
    }
  };

  function applyRoundMetrics(entries, roundBallots, profileKeys = ['wins', 'pts1']) {
    if (!roundBallots.length) return { expectedRounds: 0, ambiguousCodes: [] };
    const expectedRounds = Math.max(...roundBallots.map((ballot) => ballot.round));
    const byCode = new Map();
    entries.forEach((entry) => {
      const code = key(entry.code);
      if (!code) return;
      if (!byCode.has(code)) byCode.set(code, []);
      byCode.get(code).push(entry);
    });
    const ambiguousCodes = [...byCode].filter(([, matches]) => matches.length > 1).map(([code]) => code);
    const roundsByCode = new Map();
    const allScored = [];
    const judgeScores = new Map();
    const addRound = (code, value) => {
      if (!roundsByCode.has(code)) roundsByCode.set(code, []);
      roundsByCode.get(code).push(value);
      if (value.points > 0) {
        allScored.push(value.points);
        if (!judgeScores.has(value.judge)) judgeScores.set(value.judge, []);
        judgeScores.get(value.judge).push(value.points);
      }
    };
    for (const ballot of roundBallots) {
      addRound(key(ballot.affCode), { round: ballot.round, points: ballot.affPoints, opponent: key(ballot.negCode), judge: ballot.judge, result: /^aff/i.test(ballot.winner) ? 'W' : 'L' });
      addRound(key(ballot.negCode), { round: ballot.round, points: ballot.negPoints, opponent: key(ballot.affCode), judge: ballot.judge, result: /^neg/i.test(ballot.winner) ? 'W' : 'L' });
    }
    const globalStats = sampleStats(allScored);
    const perJudge = new Map([...judgeScores].map(([judge, scores]) => [judge, sampleStats(scores)]));
    for (const entry of entries) {
      const code = key(entry.code);
      if (!code || ambiguousCodes.includes(code)) continue;
      const rounds = roundsByCode.get(code) || [];
      if (!rounds.length) continue;
      const raw = rounds.map((round) => round.points);
      const rawAverage = sum(raw) / raw.length;
      const filled = [...raw, ...Array(Math.max(0, expectedRounds - raw.length)).fill(rawAverage)].sort((a, b) => a - b);
      const trim = (count) => filled.length > count * 2 ? filled.slice(count, filled.length - count) : [];
      setMetric(entry, 'Pts -1HL', sum(trim(1)));
      setMetric(entry, 'Pts -2HL', sum(trim(2)));
      setMetric(entry, 'Pts', sum(filled));
      entry.metrics.Ballots = rounds.sort((a, b) => a.round - b.round).map((round) => `R${round.round}${round.result}${round.points.toFixed(1)}`).join(',');
      const adjusted = rounds.map((round) => {
        if (round.points <= 0) return 0;
        const stats = perJudge.get(round.judge);
        return stats?.sd > 0 ? ((round.points - stats.mean) / stats.sd) * globalStats.sd + globalStats.mean : globalStats.mean;
      });
      const adjustedAverage = sum(adjusted) / adjusted.length;
      setMetric(entry, 'Z1', sum(adjusted) + Math.max(0, expectedRounds - adjusted.length) * adjustedAverage);
      // Z2 uses a narrower comparison population than Z1. The public round
      // pages do not expose every input needed for it, so this is displayed as
      // an approximation and never silently claimed as exact.
      setMetric(entry, 'Z2 approx.', sum(adjusted) + Math.max(0, expectedRounds - adjusted.length) * adjustedAverage);
      entry._opponents = rounds.map((round) => round.opponent);
    }
    const priorToOpponentSeed = profileKeys.slice(0, Math.max(0, profileKeys.indexOf('osd')));
    const partialFields = priorToOpponentSeed.length ? priorToOpponentSeed : ['wins', 'pts1'];
    const partialDirection = { wins: -1, pts1: -1, pts2: -1, pts: -1, opw: -1, z1: -1, z2: -1 };
    const partialValue = (entry, field) => field === 'wins' ? entry.wins : metricNumber(entry, field);
    const partial = [...entries].sort((a, b) => {
      for (const field of partialFields) {
        const aValue = partialValue(a, field);
        const bValue = partialValue(b, field);
        if (aValue === bValue) continue;
        if (aValue === null) return 1;
        if (bValue === null) return -1;
        return (partialDirection[field] || -1) * (aValue - bValue);
      }
      return a.sourceOrder - b.sourceOrder;
    });
    const partialSeed = new Map();
    partial.forEach((entry, index) => {
      const previous = partial[index - 1];
      const tied = previous && partialFields.every((field) => partialValue(previous, field) === partialValue(entry, field));
      partialSeed.set(key(entry.code), tied ? partialSeed.get(key(previous.code)) : index + 1);
    });
    const winsByCode = new Map(entries.map((entry) => [key(entry.code), entry.wins ?? 0]));
    for (const entry of entries) {
      if (!entry._opponents) continue;
      setMetric(entry, 'OpW', sum(entry._opponents.map((opponent) => winsByCode.get(opponent) || 0)) / expectedRounds);
      setMetric(entry, 'OSd', sum(entry._opponents.map((opponent) => partialSeed.get(opponent) || 0)) / expectedRounds);
    }
    return { expectedRounds, ambiguousCodes };
  }

  function profileFor(ids) {
    return PROFILES[`${ids?.tournId || ''}:${ids?.eventId || ''}`] || { ...FALLBACK_PROFILE };
  }

  function auditInputs(entries, ballots) {
    const issues=[], seen=new Set(), unique=[], counts=new Map(), codes=new Map();
    const expected=Math.max(0,...entries.map(e=>e.wins||0),...ballots.map(b=>b.round));
    entries.forEach(e=>{const k=key(e.code);codes.set(k,(codes.get(k)||0)+1);});
    for(const b of ballots){
      const signature=JSON.stringify([b.round,key(b.affCode),key(b.negCode),clean(b.judge),b.winner,b.affPoints,b.negPoints]);
      if(seen.has(signature)){issues.push({type:'Duplicate ballot',entry:`${b.affCode} / ${b.negCode}`,detail:`Round ${b.round}: identical ballot ignored.`});continue;}
      seen.add(signature);unique.push(b);
      for(const [code,score,side] of [[b.affCode,b.affPoints,'aff'],[b.negCode,b.negPoints,'neg']]){
        const k=key(code);if(!codes.has(k))issues.push({type:'Unmatched code',entry:code,detail:`Round ${b.round}: not found in entry roster.`});
        if(!counts.has(k))counts.set(k,[]);counts.get(k).push({round:b.round,win:key(b.winner)===side});
        if(!Number.isFinite(score)||score<=0)issues.push({type:'Missing/zero score',entry:code,detail:`Round ${b.round}: score is missing or zero; verify the ballot.`});
        if(!/^(aff|neg)$/i.test(clean(b.winner)))issues.push({type:'Unknown result',entry:code,detail:`Round ${b.round}: winner is not Aff or Neg.`});
      }
    }
    const rounds=new Set(unique.map(b=>b.round));
    for(let r=1;r<=expected;r++)if(!rounds.has(r))issues.push({type:'Missing round page',entry:'Entire event',detail:`No ballots read for round ${r}.`});
    for(const e of entries){const rows=counts.get(key(e.code))||[], n=new Set(rows.map(r=>r.round)).size;
      if(codes.get(key(e.code))>1)issues.push({type:'Duplicate entry code',entry:e.code,detail:'Multiple roster entries share this code; ballot matching is ambiguous.'});
      if(rows.length!==n)issues.push({type:'Multiple ballots in a round',entry:e.code,detail:'Panel ballots or conflicting duplicate records need review.'});
      if(n<expected)issues.push({type:'Incomplete scores',entry:e.code||e.label,detail:`${n}/${expected} rounds visible. Bye, forfeit, withdrawal or missing publication cannot be distinguished.`});
      const wins=rows.filter(r=>r.win).length;
      if(Number.isFinite(e.wins)&&(e.wins<wins||e.wins>wins+expected-n))issues.push({type:'Record mismatch',entry:e.code||e.label,detail:`Roster says ${e.wins} wins; visible ballots show ${wins} wins in ${n} rounds.`});
    }
    return {issues,ballots:unique,expected,rounds:[...rounds].sort((a,b)=>a-b)};
  }

  function candidateOrders(entries, ballots) {
    const protocols=[['Points: HL → 2HL → total',['wins','pts1','pts2','pts']],['Points: HL → total',['wins','pts1','pts']],['Opponent seed after HL',['wins','pts1','osd','pts']],['Judge adjustment after HL',['wins','pts1','z1','osd']],['Opponent wins first',['wins','opw','pts']]];
    return protocols.map(([name,fields])=>{
      const copy=entries.map(e=>({...e,metrics:{...e.metrics},_numericMetrics:{...e._numericMetrics}}));
      applyRoundMetrics(copy,ballots,fields);
      const value=(e,f)=>f==='wins'?e.wins:metricNumber(e,f);
      const compare=(a,b)=>{for(const f of fields){const av=value(a,f),bv=value(b,f);if(av===bv)continue;if(av===null)return 1;if(bv===null)return -1;const d=(f==='osd'?1:-1)*(av-bv);if(Math.abs(d)>1e-7)return d;}return 0;};
      copy.sort((a,b)=>compare(a,b)||a.sourceOrder-b.sourceOrder);
      let start=0;while(start<copy.length){let end=start+1;while(end<copy.length&&compare(copy[start],copy[end])===0)end++;for(let i=start;i<end;i++)copy[i]._candidateRange=[start+1,end];start=end;}
      return {name,entries:copy};
    });
  }

  function analyzeReports(reports, roundBallots = [], ids = {}) {
    if (!reports.length) throw new Error('No usable entry-results table was found. Open the published Prelim Records page and try again.');
    const records = reports.filter((report) => !report.isSpeakerReport && report.columns.wins >= 0 && /ranked_list\.mhtml/.test(report.pageUrl || ''));
    const best = [...(records.length ? records : reports)].sort((a, b) => b.score - a.score || b.entries.length - a.entries.length)[0];
    const merged = new Map();
    for (const entry of best.entries) {
      const identity=identityKey(entry), unique=merged.has(identity)?`${identity}:row:${entry.sourceOrder}`:identity;
      merged.set(unique, { ...entry, metrics: { ...entry.metrics } });
    }
    for (const report of reports) {
      for (const incoming of report.entries) {
        const incomingKeys = [identityKey(incoming), incoming.code && `code:${key(incoming.code)}`, incoming.name && `name:${key(incoming.name)}:${key(incoming.school)}`].filter(Boolean);
        let existingKey = incomingKeys.find((candidate) => merged.has(candidate));
        if (!existingKey) {
          existingKey = [...merged.keys()].find((candidate) => {
            const entry = merged.get(candidate);
            return (incoming.code && entry.code && key(incoming.code) === key(entry.code)) ||
              (incoming.name && entry.name && key(incoming.name) === key(entry.name));
          });
        }
        if (!existingKey) continue;
        const entry = merged.get(existingKey);
        entry.code ||= incoming.code;
        entry.name ||= incoming.name;
        entry.school ||= incoming.school;
        entry.entryId ||= incoming.entryId;
        // Published seed/place values are intentionally ignored. They are the
        // answer key, not an input to cracking the bracket.
        entry.wins ??= incoming.wins;
        entry.losses ??= incoming.losses;
        entry.ballots ??= incoming.ballots;
        Object.assign(entry.metrics, incoming.metrics);
      }
    }

    let entries = [...merged.values()];
    const audit=auditInputs(entries,roundBallots);
    roundBallots=audit.ballots;
    const profile = profileFor(ids);
    const derived = applyRoundMetrics(entries, roundBallots, profile.keys);
    const directions = { wins: -1, pts1: -1, pts2: -1, pts: -1, opw: -1, z1: -1, z2: -1, osd: 1 };
    const comparable = (entry, field) => field === 'wins' ? entry.wins : metricNumber(entry, field);
    entries.sort((a, b) => {
      for (const field of profile.keys.filter((value) => value !== 'random')) {
        const aValue = comparable(a, field);
        const bValue = comparable(b, field);
        if (aValue === bValue) continue;
        if (aValue === null) return 1;
        if (bValue === null) return -1;
        return directions[field] * (aValue - bValue);
      }
      return a.sourceOrder - b.sourceOrder;
    });
    entries.forEach((entry, index) => { entry.seed = index + 1; entry.uncertain = false; entry.tieRange = null; });

    const groups = [];
    {
      let start = 0;
      while (start < entries.length) {
        const signature = profile.keys.filter((value) => value !== 'random').map((field) => comparable(entries[start], field)).join('|');
        let end = start + 1;
        while (signature && end < entries.length && profile.keys.filter((value) => value !== 'random').map((field) => comparable(entries[end], field)).join('|') === signature) end += 1;
        if (end - start > 1) {
          const group = { from: start + 1, to: end, entries: entries.slice(start, end) };
          group.entries.forEach((entry) => { entry.uncertain = true; entry.tieRange = [group.from, group.to]; });
          groups.push(group);
        }
        start = end;
      }
    }

    const labels = { wins: 'wins', pts1: 'points −1 high/low', pts2: 'points −2 high/low', pts: 'total points', opw: 'opponent wins', z1: 'judge-adjusted points', z2: 'judge-adjusted points (approx.)', osd: 'average opponent seed', random: 'random' };
    const missingNeeded = profile.keys.filter((field) => field !== 'random').some((field) => entries.some((entry) => comparable(entry, field) === null));
    const hasRandom = profile.keys.includes('random');
    // Unknown protocols and missing ballots cannot support an exact seed claim.
    for (const entry of entries) {
      if (profile.inferred || !entry._opponents || entry._opponents.length < derived.expectedRounds || derived.ambiguousCodes.includes(key(entry.code))) {
        const cohort = entries.filter((other) => other.wins === entry.wins);
        entry.uncertain = true;
        entry.tieRange = [Math.min(...cohort.map((other) => other.seed)), Math.max(...cohort.map((other) => other.seed))];
      }
    }
    if (profile.warning) {
      entries.filter((entry) => entry.wins === 4).forEach((entry) => {
        const cohort = entries.filter((other) => other.wins === entry.wins);
        entry.uncertain = true;
        entry.tieRange = [cohort[0].seed, cohort[cohort.length - 1].seed];
      });
    }
    const confidence = missingNeeded || profile.inferred || profile.warning || entries.some((entry) => entry.uncertain) ? 'medium' : (hasRandom && groups.length ? 'medium' : 'high');
    let explanation = `${profile.name}: ${profile.keys.map((field) => labels[field]).join(' → ')}. Calculated from prelim records and round ballots; published seeds/brackets were not read.`;
    if (hasRandom) explanation += ' Random only matters when every earlier tiebreak ties and cannot be reproduced.';
    if (profile.inferred) explanation += ' This tournament did not match a validated profile, so confirm its configured tiebreak order.';
    if (profile.warning) explanation += ` Known limitation: ${profile.warning}`;
    if (derived.ambiguousCodes.length) explanation += ` ${derived.ambiguousCodes.length} duplicate entry code(s) could not be matched unambiguously.`;
    const candidates=candidateOrders(entries,roundBallots);
    for(const entry of entries){
      const ranges=candidates.flatMap(c=>c.entries.filter(e=>identityKey(e)===identityKey(entry)).map(e=>e._candidateRange));
      entry.candidateRange=ranges.length?[Math.min(...ranges.map(r=>r[0])),Math.max(...ranges.map(r=>r[1]))]:[entry.seed,entry.seed];
      entry.auditIssues=audit.issues.filter(i=>key(i.entry)===key(entry.code)||i.entry==='Entire event');
      const missingProtocolMetric=profile.keys.some(f=>f!=='wins'&&f!=='random'&&metricNumber(entry,f)===null);
      if(missingProtocolMetric)entry.auditIssues.push({type:'Unavailable tiebreak',entry:entry.code||entry.label,detail:'At least one configured tiebreak cannot be reconstructed; displayed order is provisional.'});
      if(profile.inferred){entry.uncertain=true;entry.tieRange=entry.candidateRange;}
      if(entry.auditIssues.length){const cohort=entries.filter(e=>e.wins===entry.wins);entry.uncertain=true;entry.tieRange=[cohort[0].seed,cohort[cohort.length-1].seed];}
    }
    const recordsOnly = !entries.some(entry =>
      ['pts','pts1','pts2','z1','z2'].some(field => metricNumber(entry,field) > 0)
    );
    if (recordsOnly) {
      const allWinsKnown = entries.every(entry => Number.isFinite(entry.wins));
      for (const entry of entries) {
        entry.uncertain = true;
        entry.tieRange = allWinsKnown
          ? [entries.findIndex(other => other.wins === entry.wins) + 1, entries.findLastIndex(other => other.wins === entry.wins) + 1]
          : [1, entries.length];
      }
      explanation += ' Speaker-point tiebreaks are unavailable. Seed ranges use prelim wins.';
    }
    const finalConfidence=audit.issues.some(i=>['Record mismatch','Missing round page','Duplicate entry code'].includes(i.type))?'low':audit.issues.length||entries.some(e=>e.uncertain)?'medium':confidence;
    return { entries, best, reports, recordsOnly, confidence:recordsOnly?'low':finalConfidence, explanation, uncertaintyGroups: groups, profile, expectedRounds: derived.expectedRounds, audit, candidates };
  }

  function buildBracket(entries, qualifierCount, bracketSize = nextPowerOfTwo(Math.max(2, qualifierCount))) {
    const size = Number(bracketSize);
    if (!isPowerOfTwo(size) || size < 2) throw new Error('Bracket size must be a power of two.');
    if (qualifierCount > size) throw new Error('The number of qualifiers cannot exceed the bracket size.');
    const order = seedOrder(size);
    const seedMap = new Map(entries.map((entry) => [entry.seed, entry]));
    const slots = order.map((seed) => ({
      seed,
      entry: seed <= qualifierCount ? seedMap.get(seed) || null : null,
      bye: seed > qualifierCount
    }));
    const rounds = [];
    let fieldSize = size;
    let matchCount = size / 2;
    while (matchCount >= 1) {
      rounds.push({ name: roundName(fieldSize), fieldSize, matchCount });
      fieldSize /= 2;
      matchCount /= 2;
    }
    return { size, qualifierCount, slots, rounds };
  }

  function findPath(entry, bracket) {
    const slotIndex = bracket.slots.findIndex((slot) => slot.seed === entry.seed);
    if (slotIndex < 0 || entry.seed > bracket.qualifierCount) return [];
    return bracket.rounds.map((round, roundIndex) => {
      const half = 2 ** roundIndex;
      const block = half * 2;
      const blockStart = Math.floor(slotIndex / block) * block;
      const inFirstHalf = slotIndex - blockStart < half;
      const opposingStart = blockStart + (inFirstHalf ? half : 0);
      const opposing = bracket.slots.slice(opposingStart, opposingStart + half)
        .filter((slot) => slot.seed <= bracket.qualifierCount)
        .map((slot) => slot.entry ? { seed: slot.seed, label: slot.entry.label } : { seed: slot.seed, label: 'Unknown entry' });
      return { round: round.name, opposing };
    });
  }

  const speakerLabels = {pts1:'High-low',pts2:'Double high-low',pts:'Total points',z1:'Judge-adjusted (Z1)'};
  const publicApi = { seedOrder, inferBreakSize, inferWinningRecordBreak, buildBracket, findPath, analyzeReports, parseResultDocument, parseRoundResultDocument, prelimRoundNumber, discoverUrls, detectPublishedBracket, detectPublishedBreakSize, scoreSummaryFromRecord, applyRoundMetrics, profileFor };
  globalThis.TabroomBracketCracker = publicApi;
  Object.assign(publicApi, { shareText, shareDocument, visualShareDocument, bracketSvg, projectedPairings, auditInputs, candidateOrders, uncertainPath, elimFieldSize, parseElimPairs, validateElimPairs, constrainPostedSeeds, solvePossibleLayout, inferRunoffField, generatedOpeningTable, speakerRanking, speakerExportSections, speakerExportHtml });
  if (typeof document === 'undefined') return;

  const state = { data: null, ids: null, qualifierCount: null, bracketSize: null, activeTab: 'seeds', selectedSeed: null, bracketZoom: 0.8, displayMode: 'code', pairingRound: 0, loading: false, errors: [] };

  function injectStyles(shadowRoot) {
    if (shadowRoot.querySelector('#tbc-styles')) return;
    const style = document.createElement('style');
    style.id = 'tbc-styles';
    style.textContent = `
      :host{all:initial;color-scheme:light;font-family:Inter,ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#172033;font-size:16px;line-height:1.4}
      *,*::before,*::after{box-sizing:border-box} button,select,input{font:inherit;letter-spacing:normal;text-transform:none;margin:0}
      #tbc-launch-button{all:unset;display:block;border-radius:0;background:#172554;color:#fff;padding:12px 18px;font:700 14px/1.2 Inter,ui-sans-serif,system-ui;box-shadow:0 8px 26px #0004;cursor:pointer;white-space:nowrap}
      #tbc-launch-button:hover{background:#1e3a8a} #tbc-launch-button:focus-visible{outline:3px solid #93c5fd;outline-offset:3px}
      .tbc-overlay{position:fixed;inset:0;background:#071124aa;backdrop-filter:blur(5px);font-family:inherit;color:#172033}
      .tbc-shell{position:absolute;top:24px;bottom:24px;left:50%;transform:translateX(-50%);width:calc(100vw - 40px);max-width:1600px;background:#f8fafc;border-radius:0;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 28px 80px #0008}
      .tbc-head{min-height:78px;background:linear-gradient(120deg,#172554,#1d4ed8);color:white;padding:16px 22px;display:flex;gap:16px;align-items:center}.tbc-title{min-width:0}.tbc-head h2{margin:0;font-size:20px;line-height:1.2;font-weight:800}.tbc-head p{margin:5px 0 0;font-size:12px;line-height:1.3;opacity:.78}.tbc-spacer{flex:1 1 auto;min-width:12px}.tbc-head-actions{display:flex;gap:8px;align-items:center;flex:0 0 auto}.tbc-btn,.tbc-select{appearance:auto;border:1px solid #cbd5e1;border-radius:0;padding:8px 11px;background:white;color:#172033;font:600 13px/1.2 Inter,ui-sans-serif,system-ui;white-space:nowrap;min-width:max-content}.tbc-break-input{width:76px;min-width:76px}.tbc-btn{appearance:none;cursor:pointer}.tbc-btn:hover{filter:brightness(.97)}.tbc-close{background:#ffffff18;border-color:#ffffff38;color:white}.tbc-icon-btn{width:38px;min-width:38px;height:36px;padding:0;display:grid;place-items:center;font-size:18px}
      .tbc-toolbar{position:relative;z-index:40;min-height:58px;padding:10px 18px;border-bottom:1px solid #dbe3ef;background:white;flex:0 0 auto;overflow:visible}.tbc-toolbar-main{display:flex;gap:10px;align-items:center;flex-wrap:wrap;min-height:38px;min-width:0}.tbc-tabs{display:flex;gap:5px;flex:0 0 auto}.tbc-tab{appearance:none;border:0;background:transparent;padding:9px 13px;border-radius:0;cursor:pointer;font:700 13px/1.2 Inter,ui-sans-serif,system-ui;color:#526075;white-space:nowrap;min-width:max-content}.tbc-tab:hover{background:#f1f5f9}.tbc-tab.active{background:#dbeafe;color:#1d4ed8}.tbc-settings{display:flex;align-items:center;gap:10px;margin-left:auto;flex-wrap:wrap}.tbc-break-label{display:flex;align-items:center;gap:7px;font-size:13px;font-weight:650;white-space:nowrap}.tbc-pill{flex:0 0 auto;border-radius:0;padding:4px 9px;font-weight:800;text-transform:uppercase;font-size:10px;line-height:1.2;white-space:nowrap}.tbc-high{background:#dcfce7;color:#166534}.tbc-medium{background:#eee;color:#333}.tbc-low{background:#fee2e2;color:#991b1b}.tbc-download-menu{position:relative;flex:0 0 auto}.tbc-download-menu summary{list-style:none}.tbc-download-menu summary::-webkit-details-marker{display:none}.tbc-download-pop{position:absolute;right:0;top:42px;z-index:50;width:210px;padding:8px;display:grid;gap:7px;background:white;border:1px solid #dbe3ef;border-radius:0;box-shadow:0 16px 38px #0f172a2b}.tbc-download-pop .tbc-btn{text-align:left;width:100%}
      .tbc-content{padding:18px;overflow:auto;flex:1 1 auto;min-height:0;background:#f8fafc}.tbc-content.tbc-bracket-content{padding:0;background:#fff}.tbc-card{background:white;border:1px solid #dbe3ef;border-radius:0;overflow:auto}.tbc-note{margin-bottom:14px;padding:11px 13px;background:#eff6ff;border-left:4px solid #3b82f6;border-radius:0;font-size:13px;line-height:1.45}.tbc-bracket-content>.tbc-note{margin:12px 14px 0}.tbc-method{display:inline;margin-left:9px}.tbc-method summary{display:inline;cursor:pointer;color:#111;font-weight:700}.tbc-method div{margin-top:8px;color:#475569}.tbc-error{background:#fef2f2;border-color:#ef4444}.tbc-table{width:100%;min-width:980px;border-collapse:collapse;font-size:13px;line-height:1.35}.tbc-table th{position:static;background:#eef2ff;color:#334155;text-align:left;padding:10px;border-bottom:1px solid #cbd5e1;font-weight:750;white-space:nowrap}.tbc-table td{padding:9px 10px;border-bottom:1px solid #e7edf5;vertical-align:top}.tbc-table tr:last-child td{border-bottom:0}.tbc-table td:first-child{font-variant-numeric:tabular-nums}.tbc-table td:last-child{min-width:145px;white-space:nowrap}.tbc-uncertain{background:#f5f5f5}.tbc-muted{color:#64748b}.tbc-metrics{font-size:12px;min-width:340px;max-width:600px;white-space:normal}.tbc-bracket-tools{position:sticky;top:0;left:0;z-index:30;height:48px;padding:8px 14px;display:flex;align-items:center;gap:8px;background:#ffffffed;border-bottom:1px solid #dbe3ef;backdrop-filter:blur(8px)}.tbc-bracket-tools strong{margin-right:4px}.tbc-zoom-value{min-width:52px;text-align:center;font-size:12px;font-weight:800;color:#475569}.tbc-bracket-stage{padding:12px 14px 24px;min-width:max-content}.tbc-bracket{display:flex;min-width:max-content;align-items:stretch;background:#fff;border:1px solid #bbb;border-radius:0;overflow:visible;color:#172033;box-shadow:0 8px 24px #33415514;transform-origin:top left}.tbc-round{width:252px;flex:0 0 252px;border-right:1px solid #ddd;background:#fff}.tbc-round:last-child{border-right:0}.tbc-round h3{position:sticky;top:48px;z-index:10;height:38px;font-size:12px;line-height:36px;color:#111;margin:0;padding:0 12px;background:#eee;border-top:2px solid #999;border-bottom:1px solid #ccc;font-weight:800;letter-spacing:.01em}.tbc-round-body{position:relative;height:var(--tbc-bracket-height)}.tbc-match{position:absolute;left:10px;right:24px;height:50px;border:1px solid #d9d3c9;border-radius:0;background:#fff;box-shadow:0 2px 7px #33415512;overflow:visible}.tbc-match::before{content:"";position:absolute;right:-25px;top:50%;width:25px;border-top:1px solid #b8bec7}.tbc-match::after{content:"";position:absolute;right:-25px;top:calc(50% - 5px);border-top:5px solid transparent;border-bottom:5px solid transparent;border-left:7px solid #b8bec7}.tbc-round:last-child .tbc-match::before,.tbc-round:last-child .tbc-match::after{display:none}.tbc-team{height:24px;padding:3px 7px;display:flex;gap:6px;align-items:center;border-bottom:1px dotted #c7c7c7;font-size:12px;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.tbc-team:last-child{border-bottom:0}.tbc-team>span:last-child{overflow:hidden;text-overflow:ellipsis}.tbc-bracket .tbc-seed{display:inline-flex;flex:0 0 27px;width:27px;height:auto;border-radius:0;background:transparent;color:#0f172a;align-items:center;justify-content:flex-start;font-weight:800}.tbc-bracket .tbc-muted{color:#64748b;background:#f8fafc}.tbc-bracket .tbc-bye{color:#94a3b8;background:#f8fafc;font-style:italic}.tbc-champion{width:190px;flex-basis:190px;background:#f5f5f5}.tbc-champion .tbc-match{height:42px;border-color:#bfdbfe;background:#eff6ff}.tbc-champion .tbc-team{height:40px;font-weight:800;color:#075985;border-bottom:0;white-space:normal}.tbc-seed{display:inline-flex;width:25px;height:22px;border-radius:0;background:#dbeafe;color:#1d4ed8;align-items:center;justify-content:center;font-weight:800}.tbc-bye{color:#94a3b8;font-style:italic}.tbc-path{display:grid;gap:10px}.tbc-path-step{background:white;border:1px solid #dbe3ef;border-radius:0;padding:12px}.tbc-path-step strong{display:block;margin-bottom:5px}.tbc-empty{text-align:center;padding:56px 20px;color:#64748b}.tbc-loader{width:30px;height:30px;border:4px solid #dbeafe;border-top-color:#2563eb;border-radius:0;animation:tbcspin .8s linear infinite;margin:0 auto 15px}@keyframes tbcspin{to{transform:rotate(360deg)}}
      @media(max-width:900px){.tbc-shell{inset:0;transform:none;width:auto;max-width:none;border-radius:0}.tbc-head{min-height:64px;padding:12px 14px}.tbc-head h2{font-size:17px}.tbc-head p{display:none}.tbc-toolbar{padding:8px 10px}.tbc-toolbar-main{gap:7px}.tbc-settings{width:100%;margin-left:0}.tbc-tabs{overflow-x:auto}.tbc-tab{flex:1 0 auto}.tbc-content{padding:10px}.tbc-refresh-label{display:none}}
    `;
    style.textContent += `
      .tbc-shell,.tbc-card,.tbc-btn,.tbc-select,.tbc-tab,.tbc-note,.tbc-match{border-radius:0}.tbc-round,.tbc-round h3,.tbc-bracket,.tbc-champion{background:white!important;color:black!important}.tbc-round h3{border-color:#888!important}.tbc-match::before,.tbc-match::after{display:none!important}.tbc-pill{background:#eee!important;color:#111!important}.tbc-pairings{width:100%;border-collapse:collapse;font-size:15px}.tbc-pairings td,.tbc-pairings th{padding:12px;border:1px solid #aaa;text-align:left}.tbc-pairings tbody tr:nth-child(even){background:#ededed}.tbc-pairings tbody tr:nth-child(odd){background:white}
      .tbc-head{background:#fff;color:#111;border-bottom:1px solid #bbb;flex-shrink:0}.tbc-head p{opacity:1;color:#555}.tbc-close{background:white;border-color:#aaa;color:#111}
      .tbc-content,.tbc-content.tbc-bracket-content,.tbc-shell{background:#fff;color:#111}.tbc-note{background:#f6f6f6;border-color:#777}.tbc-tab.active{background:#eee;color:#111}.tbc-table th{background:#eee;color:#111}.tbc-table td{font-size:14px}.tbc-readable{white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.65 ui-monospace,Consolas,monospace;color:#111;background:white;border:1px solid #bbb;padding:16px;width:100%;margin-top:16px}.tbc-bracket-tools{height:auto;min-height:48px;flex-wrap:wrap;background:white}.tbc-bracket-content details>summary{cursor:pointer;font-weight:700;padding:8px 0}.tbc-download-pop{max-height:60vh;overflow:auto} .tbc-mount *, .tbc-mount *::before, .tbc-mount *::after, #tbc-launch-button{border-radius:0!important}
    `;
    shadowRoot.append(style);
  }

  function viewLabel(entry) {
    return state.displayMode === 'name' ? entry.name || entry.code || entry.label : entry.code || entry.label || entry.name;
  }

  function entryDisplay(entry) {
    if (entry.code && entry.name && key(entry.code) !== key(entry.name)) return `${entry.code} — ${entry.name}`;
    return entry.code || entry.name || entry.school || 'Unknown entry';
  }

  function metricsText(entry) {
    const priority = [];
    if (entry.wins !== null) priority.push(`Wins: ${entry.wins}${entry.losses !== null ? `–${entry.losses}` : ''}`);
    if (entry.ballots !== null) priority.push(`Ballots: ${entry.ballots}`);
    for (const [label, value] of Object.entries(entry.metrics)) {
      if (clean(value) && !priority.some((item) => key(item.split(':')[0]) === key(label))) priority.push(`${label}: ${value}`);
      if (priority.length >= 5) break;
    }
    return priority.join(' · ');
  }

  const xmlCell = (value, header = false) => {
    const numeric = typeof value === 'number' && Number.isFinite(value);
    return `<Cell${header ? ' ss:StyleID="Header"' : ''}><Data ss:Type="${numeric ? 'Number' : 'String'}">${escapeHtml(value)}</Data></Cell>`;
  };
  const xmlRow = (values, header = false) => `<Row>${values.map((value) => xmlCell(value, header)).join('')}</Row>`;

  const recordsOnlyNote = 'Speaker-point tiebreaks are unavailable. Seed ranges use prelim wins. To build a layout from posted opponents, open Checks and check posted outrounds.';
  function recordSeedRange(entry) {
    const [first, last] = entry.tieRange;
    return first === last ? String(first) : first + '–' + last;
  }

  function recordQualification(entry, cutoff) {
    const [first, last] = entry.tieRange;
    return last <= cutoff ? 'Within cutoff' : first > cutoff ? 'Outside cutoff' : 'Cutoff uncertain';
  }

  function downloadExcelWorkbook() {
    const bracket = buildBracket(state.data.entries, state.qualifierCount, state.bracketSize);
    const seedRows = state.data.entries.map((entry) => {
      const qualified = entry.seed <= state.qualifierCount;
      const slotIndex = bracket.slots.findIndex((slot) => slot.seed === entry.seed);
      const opponent = qualified && slotIndex >= 0 ? bracket.slots[slotIndex ^ 1] : null;
      const firstOpponent = state.data.recordsOnly ? '' : !qualified ? 'Did not break'
        : opponent?.bye ? 'BYE'
          : opponent?.entry ? `${opponent.seed}. ${opponent.entry.label}`
            : opponent ? `${opponent.seed}. Unknown entry` : '';
      return [
        state.data.recordsOnly ? recordSeedRange(entry) : entry.seed, entryDisplay(entry), entry.school, entry.wins ?? '', entry.losses ?? '',
        state.data.recordsOnly ? recordQualification(entry,state.qualifierCount) : qualified ? 'Yes' : 'No', firstOpponent, entry.uncertain ? `Could be ${entry.tieRange[0]}–${entry.tieRange[1]}` : 'Exact from visible order',
        metricsText(entry), state.bracketSize, state.qualifierCount
      ];
    });
    const seedHeaders = [state.data.recordsOnly?'Seed range':'Seed', 'Entry', 'School', 'Wins', 'Losses', 'Qualified', 'First-round opponent', 'Certainty', 'Visible tiebreak data', 'Bracket size', 'Qualifier count'];
    const bracketRows = [];
    let priorRound = [];
    bracket.rounds.forEach((round, roundIndex) => {
      const currentRound = [];
      for (let matchIndex = 0; matchIndex < round.matchCount; matchIndex += 1) {
        let top;
        let bottom;
        if (roundIndex === 0) {
          const describe = (slot) => slot.bye ? 'BYE' : slot.entry ? `${slot.seed}. ${slot.entry.label}` : `${slot.seed}. Unknown entry`;
          top = describe(bracket.slots[matchIndex * 2]);
          bottom = describe(bracket.slots[matchIndex * 2 + 1]);
        } else {
          top = `Winner of ${priorRound[matchIndex * 2]}`;
          bottom = `Winner of ${priorRound[matchIndex * 2 + 1]}`;
        }
        const matchLabel = `${round.name} ${matchIndex + 1}`;
        currentRound.push(matchLabel);
        bracketRows.push([round.name, matchIndex + 1, top, bottom]);
      }
      priorRound = currentRound;
    });
    const workbook = `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Styles><Style ss:ID="Header"><Font ss:Bold="1"/><Interior ss:Color="#EEEEEE" ss:Pattern="Solid"/></Style></Styles>
<Worksheet ss:Name="Seed List"><Table>${state.data.recordsOnly?xmlRow([recordsOnlyNote]):''}${xmlRow(seedHeaders, true)}${seedRows.map((row) => xmlRow(row)).join('')}</Table></Worksheet>
${state.data.recordsOnly?'':`<Worksheet ss:Name="Bracket"><Table>${xmlRow(['Round', 'Match', 'Top', 'Bottom'], true)}${bracketRows.map((row) => xmlRow(row)).join('')}</Table></Worksheet>`}
 ${speakerExportSections(state.data,state.speakerMetric||'pts1').map(section=>`<Worksheet ss:Name="${section.kind==='published'?'Published Speakers':'Estimated Speakers'}"><Table>${xmlRow([section.title])}${xmlRow([section.note])}${xmlRow(section.headers,true)}${section.rows.map(row=>xmlRow(row)).join('')}</Table></Worksheet>`).join('')}
</Workbook>`;
    const blob = new Blob([workbook], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = `tabroom-bracket-${state.ids?.tournId || 'tournament'}-${state.ids?.eventId || state.ids?.resultId || 'event'}.xls`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  function downloadCsv() {
    const bracket = buildBracket(state.data.entries, state.qualifierCount, state.bracketSize);
    const safe = (value) => {
      let text = String(value ?? '');
      if (/^[\t\r\n]|^[\s\uFEFF]*[=+\-@]/u.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const lines = [
      ['Seed List'],
      ...(state.data.recordsOnly?[[recordsOnlyNote]]:[]),
      [state.data.recordsOnly?'Seed range':'Seed', 'Entry', 'School', 'Wins', 'Losses', 'Qualified', 'Certainty'],
      ...state.data.entries.map((entry) => [state.data.recordsOnly?recordSeedRange(entry):entry.seed, entryDisplay(entry), entry.school, entry.wins ?? '', entry.losses ?? '', state.data.recordsOnly?recordQualification(entry,state.qualifierCount):entry.seed <= state.qualifierCount ? 'Yes' : 'No', entry.uncertain ? `Could be ${entry.tieRange[0]}–${entry.tieRange[1]}` : 'Exact from visible order']),
      ...(state.data.recordsOnly?[]:[[], ['Bracket'], ['Round', 'Match', 'Top', 'Bottom']])
    ];
    let prior = [];
    if (!state.data.recordsOnly) bracket.rounds.forEach((round, roundIndex) => {
      const current = [];
      for (let index = 0; index < round.matchCount; index += 1) {
        const describe = (slot) => slot.bye ? 'BYE' : slot.entry ? `${slot.seed}. ${slot.entry.label}` : `${slot.seed}. Unknown entry`;
        const top = roundIndex === 0 ? describe(bracket.slots[index * 2]) : `Winner of ${prior[index * 2]}`;
        const bottom = roundIndex === 0 ? describe(bracket.slots[index * 2 + 1]) : `Winner of ${prior[index * 2 + 1]}`;
        const label = `${round.name} ${index + 1}`;
        current.push(label);
        lines.push([round.name, index + 1, top, bottom]);
      }
      prior = current;
    });
    for(const section of speakerExportSections(state.data,state.speakerMetric||'pts1'))lines.push([], [section.title], [section.note], section.headers,...section.rows);
    const blob = new Blob([`\uFEFF${lines.map((row) => row.map(safe).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = `tabroom-bracket-${state.ids?.tournId || 'tournament'}-${state.ids?.eventId || state.ids?.resultId || 'event'}.csv`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  function shareText(entries, qualifiers, size, title = 'Predicted elimination paths') {
    const bracket = buildBracket(entries, qualifiers, size);
    const describe = (entry) => `${entry.seed}. ${entry.code || entry.label || entry.name}${entry.uncertain ? ' [SEED UNCERTAIN]' : ''}`;
    const lines = [title, `${qualifiers} qualifiers | ${size} slots | ${size-qualifiers} byes`,
      'PREDICTION: later opponents depend on winners. Seed uncertainty can change every path.', '', 'OPENING MATCHUPS'];
    for (let i=0; i<bracket.slots.length; i+=2) {
      const a=bracket.slots[i], b=bracket.slots[i+1];
      if (!a.entry && !b.entry) continue;
      lines.push(`${a.entry ? describe(a.entry) : 'BYE'} vs ${b.entry ? describe(b.entry) : 'BYE'}`);
    }
    lines.push('', 'PATHS — find your entry name');
    for (const entry of entries.filter((entry) => entry.seed <= qualifiers)) {
      lines.push('', describe(entry));
      findPath(entry, bracket).forEach((step,index) => lines.push(`  ${step.round}: ${step.opposing.length ? (index ? 'possible: ' : '') + step.opposing.map((opponent) => `${opponent.seed}. ${opponent.label}`).join(' OR ') : 'BYE — advance'}`));
    }
    return lines.join('\n');
  }

  function escapeMultiline(text) {
    return String(text).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

  function shareDocument(text) {
    return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Debate matchups and paths</title><style>body{max-width:1100px;margin:24px auto;padding:0 16px;color:#111;background:white;font:16px/1.55 Arial,sans-serif}pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}@media print{body{max-width:none}}</style><h1>Debate matchups and paths</h1><p>Search with Ctrl+F. Later rounds list possible opponents, not confirmed pairings.</p><pre>${escapeMultiline(text)}</pre></html>`;
  }

  function currentShareText() {
    return shareText(state.data.entries, state.qualifierCount, state.bracketSize,
      `Tournament ${state.ids?.tournId || '?'} — event ${state.ids?.eventId || '?'}\n${state.data.profile.name}\n${state.data.confidence.toUpperCase()} confidence`);
  }

  function visualShareDocument(entries, qualifiers, size, title, awards=[]) {
    const bracket=buildBracket(entries,qualifiers,size);
    const team=(entry)=>entry?`${entry.seed}. ${escapeHtml(entry.code||entry.label||entry.name)}${entry.uncertain?' ≈':''}`:'BYE';
    let prior=bracket.slots.map(slot=>slot.entry?[slot.entry]:[]);
    const columns=bracket.rounds.map((round,r)=>{
      const next=[];
      const matches=Array.from({length:round.matchCount},(_,i)=>{
        const a=prior[i*2]||[],b=prior[i*2+1]||[];
        const label=(group,which)=>group.length===0?'BYE':group.length===1?team(group[0]):`Winner of ${escapeHtml(bracket.rounds[r-1].name)} match ${which+1}`;
        next.push([...a,...b]);
        return `<div class="match" style="top:${(i+.5)*2**(r+1)*30-26}px"><div>${label(a,i*2)}</div><div>${label(b,i*2+1)}</div></div>`;
      }).join('');
      prior=next;
      return `<section><h2>${escapeHtml(round.name)}</h2><div class="round">${matches}</div></section>`;
    }).join('');
    const paths=entries.filter(e=>e.seed<=qualifiers).map(entry=>({seed:entry.seed,label:`${entry.seed}. ${entry.code||entry.label||entry.name}${entry.uncertain?' — uncertain seed':''}`,steps:findPath(entry,bracket)}));
    const payload=JSON.stringify(paths).replace(/</g,'\\u003c');
    return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>*{box-sizing:border-box}body{margin:0;background:white;color:#111;font:14px/1.45 Arial,sans-serif}header{padding:16px;border-bottom:1px solid #aaa}h1{font-size:20px;margin:0 0 6px}p{margin:6px 0}select,button{font:inherit;padding:7px;border:1px solid #888;background:white;border-radius:0}.layout{display:flex;align-items:flex-start}.viewer{overflow:auto;max-height:78vh;flex:1;min-width:0}.bracket{display:flex;width:max-content;padding:0 12px 12px;zoom:.85}section{width:290px;flex:0 0 290px;border-right:1px solid #ddd}h2{position:sticky;top:0;z-index:2;background:#eee;font-size:13px;margin:0;padding:9px;border-bottom:1px solid #aaa}.round{position:relative;height:${size*30}px}.match{position:absolute;left:7px;right:17px;height:52px;border:1px solid #888;background:white;border-radius:0}.match div{height:25px;padding:3px 7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.match div+div{border-top:1px solid #ddd}.match:after{content:'→';position:absolute;right:-18px;top:16px;color:#555}aside{width:340px;flex:0 0 340px;padding:16px;max-height:78vh;overflow:auto;border-left:1px solid #aaa}aside h2{position:static;background:white;padding:0 0 8px}aside select{width:100%}.step{border-bottom:1px solid #ddd;padding:10px 0}.step strong{display:block}.step ul{padding-left:18px;margin:5px 0}@media(max-width:800px){.layout{flex-direction:column}aside{width:100%;order:-1;max-height:40vh}.viewer{width:100%}}@media print{.viewer,aside{max-height:none;overflow:visible}.layout{display:block}aside{width:100%;border:0}.bracket{zoom:.5}}</style><header><h1>${escapeHtml(title)}</h1><p>${qualifiers} qualifiers · ${size}-slot bracket · ${size-qualifiers} byes. ≈ = uncertain seed.</p><p>Predicted paths. Later opponents depend on who wins. Use the selector to see names in each round.</p><button id="smaller">−</button> <button id="larger">+</button> <button onclick="window.print()">Print / save PDF</button>${awards.length?'<a href="#speaker-awards" style="margin-left:12px;color:#111">Speaker Awards ↓</a>':''}</header><div class="layout"><div class="viewer"><div class="bracket">${columns}</div></div><aside><h2>Find my path</h2><select id="entry" aria-label="Choose entry">${paths.map(p=>`<option value="${p.seed}">${escapeHtml(p.label)}</option>`).join('')}</select><div id="path"></div></aside></div><script>const paths=${payload};const select=document.getElementById('entry');function show(){const p=paths.find(p=>p.seed===Number(select.value));const area=document.getElementById('path');area.replaceChildren();if(!p)return;for(const step of p.steps){const box=document.createElement('div');box.className='step';const h=document.createElement('strong');h.textContent=step.round;box.append(h);const list=document.createElement('ul');if(!step.opposing.length){const li=document.createElement('li');li.textContent='BYE — advance';list.append(li)}for(const o of step.opposing){const li=document.createElement('li');li.textContent=o.seed+'. '+o.label;list.append(li)}box.append(list);area.append(box)}}select.onchange=show;show();let zoom=.85;for(const [id,delta] of [['smaller',-.1],['larger',.1]])document.getElementById(id).onclick=()=>{zoom=Math.max(.4,Math.min(1.5,zoom+delta));document.querySelector('.bracket').style.zoom=zoom};</script>${speakerExportHtml(awards)}</html>`;
  }

  function saveShareFile(kind) {
    const summary = state.data.recordsOnly ? [recordsOnlyNote,...state.data.entries.map(entry=>[recordSeedRange(entry),entryDisplay(entry),entry.wins??'',recordQualification(entry,state.qualifierCount)].join(' | '))].join('\n') : currentShareText();
    const text = summary+'\n\n'+speakerExportSections(state.data,state.speakerMetric||'pts1').map(section=>[section.title,section.note,section.headers.join(' | '),...section.rows.map(row=>row.join(' | '))].join('\n')).join('\n\n');
    const blob = new Blob([kind === 'html' ? state.data.recordsOnly ? `<!doctype html><meta charset="utf-8"><title>Prelim records</title><style>body{font:14px Arial;margin:1rem}th,td{padding:.4rem;text-align:left;border-bottom:1px solid #ccc}table{border-collapse:collapse}</style><h1>Prelim records</h1><p>${escapeHtml(recordsOnlyNote)}</p>${renderSeedList()}${speakerExportHtml(speakerExportSections(state.data,state.speakerMetric||'pts1'))}` : visualShareDocument(state.data.entries,state.qualifierCount,state.bracketSize,state.data.profile.name,speakerExportSections(state.data,state.speakerMetric||'pts1')) : text], {type:kind === 'html' ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob), anchor = document.createElement('a');
    anchor.href=url;
    anchor.download=`tabroom-paths-${state.ids?.tournId || 'tournament'}-${state.ids?.eventId || 'event'}.${kind}`;
    anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function downloadShareableHtml() {
    const title = `${state.data.best.title || 'Tabroom'} — Elimination Bracket`;
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title><style>
*{box-sizing:border-box}body{margin:0;padding:24px;background:#f4f6f8;color:#172033;font:14px/1.35 Arial,sans-serif}h1{margin:0 0 5px;font-size:24px}.meta{margin:0 0 18px;color:#596579}.scroll{overflow:auto;background:white;padding:12px;border:1px solid #d9dee5;border-radius:0}.tbc-bracket{display:flex;min-width:max-content;background:#fff;border:1px solid #bbb;border-radius:0;overflow:visible;transform-origin:top left}.tbc-round{width:252px;flex:0 0 252px;border-right:1px solid #ddd;background:#fff}.tbc-round:last-child{border-right:0}.tbc-round h3{height:38px;font-size:12px;line-height:36px;color:#111;margin:0;padding:0 12px;background:#eee;border-top:2px solid #999;border-bottom:1px solid #ccc}.tbc-round-body{position:relative;height:var(--tbc-bracket-height)}.tbc-match{position:absolute;left:10px;right:24px;height:50px;border:1px solid #d9d3c9;border-radius:0;background:#fff;box-shadow:0 2px 7px #33415512}.tbc-match:before{content:"";position:absolute;right:-25px;top:50%;width:25px;border-top:1px solid #b8bec7}.tbc-match:after{content:"";position:absolute;right:-25px;top:calc(50% - 5px);border-top:5px solid transparent;border-bottom:5px solid transparent;border-left:7px solid #b8bec7}.tbc-round:last-child .tbc-match:before,.tbc-round:last-child .tbc-match:after{display:none}.tbc-team{height:24px;padding:3px 7px;display:flex;gap:6px;align-items:center;border-bottom:1px dotted #c7c7c7;font-size:12px;white-space:nowrap;overflow:hidden}.tbc-team:last-child{border-bottom:0}.tbc-team>span:last-child{overflow:hidden;text-overflow:ellipsis}.tbc-seed{display:inline-flex;flex:0 0 27px;width:27px;font-weight:800}.tbc-muted,.tbc-bye{color:#64748b;background:#f8fafc}.tbc-bye{font-style:italic}.tbc-champion{width:190px;flex-basis:190px;background:#f5f5f5}.tbc-champion .tbc-match{height:42px;border-color:#bfdbfe;background:#eff6ff}.tbc-champion .tbc-team{height:40px;font-weight:800;color:#075985;border-bottom:0;white-space:normal}
@media print{@page{size:landscape;margin:7mm}body{padding:0;background:white}.scroll{border:0;padding:0;overflow:visible}.tbc-bracket{zoom:.55!important}}
</style></head><body><h1>${escapeHtml(title)}</h1><p class="meta">${state.qualifierCount} qualifiers · ${state.bracketSize}-slot bracket · ${state.bracketSize - state.qualifierCount} byes · Generated by Tabroom Bracket Cracker v${VERSION}</p><div class="scroll">${renderBracket()}</div></body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = `tabroom-bracket-${state.ids?.tournId || 'tournament'}-${state.ids?.eventId || state.ids?.resultId || 'event'}.html`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  function speakerRanking(entries, primary='pts1') {
    const fields=[primary,...['pts1','pts2','pts'].filter(f=>f!==primary)];
    const values=e=>fields.map(f=>metricNumber(e,f));
    const ranked=entries.filter(e=>values(e)[0]!==null).map(e=>({entry:e,values:values(e)}));
    const compare=(a,b)=>{for(let i=0;i<fields.length;i++){if(a.values[i]===null||b.values[i]===null)continue;const d=b.values[i]-a.values[i];if(Math.abs(d)>1e-7)return d;}return 0;};
    // A missing metric must never be silently interpreted as a zero.
    ranked.sort((a,b)=>b.values[0]-a.values[0]);
    let start=0;while(start<ranked.length){let end=start+1;while(end<ranked.length&&Math.abs(ranked[start].values[0]-ranked[end].values[0])<1e-7)end++;
      const incomplete=ranked.slice(start,end).some(r=>r.values.some(v=>v===null));
      if(incomplete)ranked.slice(start,end).forEach(r=>{r.place=start+1;r.uncertain=end-start>1;});
      else{ranked.splice(start,end-start,...ranked.slice(start,end).sort(compare));let i=start;while(i<end){let j=i+1;while(j<end&&compare(ranked[i],ranked[j])===0)j++;for(let k=i;k<j;k++){ranked[k].place=i+1;ranked[k].uncertain=j-i>1;}i=j;}}
      start=end;
    }
    return {ranked,missing:entries.filter(e=>values(e)[0]===null)};
  }


  function speakerExportSections(data, primary='pts1') {
    const sections=[];
    const published=data.publishedAwards;
    if(published)sections.push({
      kind:'published',title:'Speaker Awards — Published',note:'Official published places; only entries listed on the awards page.',
      headers:['Place','Speaker','Code','School','Published metrics'],
      rows:published.entries.map(e=>[e.awardPlace??'—',e.name||e.code,e.code,e.school,metricsText(e)])
    });
    const {ranked,missing}=speakerRanking(data.entries,primary);
    sections.push({
      kind:'estimate',title:'Speaker Awards — Estimated ('+speakerLabels[primary]+')',
      note:'Calculated estimate, not official awards. Wins excluded; remaining point metrics break ties. ≈ indicates an unresolved tie. Missing or incomplete ballots and tournament-specific rules can change places. '+missing.length+' entries lack the selected metric.',
      headers:['Place','Speaker','Code','School','High-low','Double high-low','Total','Z1','Certainty'],
      rows:[...ranked.map(r=>[r.place+(r.uncertain?' ≈':''),r.entry.name||r.entry.code,r.entry.code,r.entry.school,...['pts1','pts2','pts','z1'].map(f=>metricNumber(r.entry,f)?.toFixed(2)??'—'),r.uncertain?'Unresolved tie':r.entry.auditIssues?.length?'Input uncertainty':'Estimate']),...missing.map(e=>['—',e.name||e.code,e.code,e.school,...['pts1','pts2','pts','z1'].map(f=>metricNumber(e,f)?.toFixed(2)??'—'),'Selected metric unavailable'])]
    });
    return sections;
  }

  function speakerTable(section, className='tbc-table') {
    return '<table class="'+className+'"><thead><tr>'+section.headers.map(h=>'<th>'+escapeHtml(h)+'</th>').join('')+'</tr></thead><tbody>'+section.rows.map(row=>'<tr>'+row.map(v=>'<td>'+escapeHtml(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  }

  function speakerExportHtml(sections) {
    if(!sections.length)return '';
    return '<div id="speaker-awards" class="speaker-export" style="padding:16px;overflow:auto"><style>.speaker-export table{border-collapse:collapse;width:100%;font:14px Arial,sans-serif}.speaker-export th,.speaker-export td{padding:8px;border-bottom:1px solid #ccc;text-align:left}.speaker-export th{background:#eee}.speaker-export tr:nth-child(even){background:#f6f6f6}.speaker-export h2{position:static;background:white;font-size:18px;padding:12px 0}@media print{.speaker-export{overflow:visible}.speaker-export thead{display:table-header-group}.speaker-export tr{break-inside:avoid}}</style>'+sections.map(section=>'<h2>'+escapeHtml(section.title)+'</h2><p>'+escapeHtml(section.note)+'</p>'+speakerTable(section,'speaker-table')).join('')+'</div>';
  }

  function renderSpeakerAwards() {
    const published=state.data.publishedAwards,primary=state.speakerMetric||'pts1';
    const mode=published?(state.speakerMode||'published'):'estimate';
    const sections=speakerExportSections(state.data,primary);
    const section=sections.find(s=>s.kind===mode)||sections.at(-1);
    const select='<label>View <select class="tbc-select" id="tbc-speaker-mode">'+(published?'<option value="published" '+(mode==='published'?'selected':'')+'>Published awards</option>':'')+'<option value="estimate" '+(mode==='estimate'?'selected':'')+'>Calculated estimate</option></select></label>';
    const metric=mode==='estimate'?'<label>Rank by <select class="tbc-select" id="tbc-speaker-metric">'+Object.entries(speakerLabels).map(([k,v])=>'<option value="'+k+'" '+(k===primary?'selected':'')+'>'+v+'</option>').join('')+'</select></label>':'';
    return '<div class="tbc-note">'+select+' '+metric+'<p>'+escapeHtml(section.note)+'</p></div><div class="tbc-card">'+speakerTable(section)+'</div>';
  }

  function renderSeedList() {
    const { entries } = state.data;
    if (state.data.recordsOnly) {
      const results = entries.map(entry => [recordSeedRange(entry), entryDisplay(entry), entry.school, entry.wins ?? '—', recordQualification(entry,state.qualifierCount)]);
      return '<div class="tbc-card">'+speakerTable({headers:['Seed range','Entry','School','Wins','Break status'],rows:results})+'</div>';
    }
    return `<div class="tbc-card"><table class="tbc-table"><thead><tr><th>Seed</th><th>Entry</th><th>School</th><th>Visible tiebreak data</th><th>Certainty</th></tr></thead><tbody>${entries.map((entry) => `
      <tr class="${entry.uncertain ? 'tbc-uncertain' : ''}"><td><strong>${entry.seed}</strong></td><td>${escapeHtml(entryDisplay(entry))}</td><td>${escapeHtml(entry.school)}</td><td class="tbc-metrics">${escapeHtml(metricsText(entry))}</td><td>${entry.uncertain ? `Could be ${entry.tieRange[0]}–${entry.tieRange[1]}` : 'Exact from visible order'}</td></tr>`).join('')}</tbody></table></div>`;
  }

  function slotHtml(slot) {
    if (slot.bye) return '<div class="tbc-team tbc-bye"><span class="tbc-seed">—</span> BYE</div>';
    if (!slot.entry) return `<div class="tbc-team"><span class="tbc-seed">${slot.seed}</span> Unknown entry</div>`;
    const uncertainty = slot.entry.uncertain ? ` title="Visible data only fixes this entry to seeds ${slot.entry.tieRange[0]}–${slot.entry.tieRange[1]}"` : '';
    return `<div class="tbc-team"${uncertainty}><span class="tbc-seed">${slot.seed}</span><span>${escapeHtml(slot.entry.label)}${slot.entry.uncertain ? ' <span title="Uncertain seed">≈</span>' : ''}</span></div>`;
  }

  function renderBracket() {
    const bracket = buildBracket(state.data.entries, state.qualifierCount, state.bracketSize);
    const slotHeight = 27;
    const matchHeight = 50;
    const bracketHeight = bracket.size * slotHeight;
    let prior = [];
    const columns = bracket.rounds.map((round, roundIndex) => {
      let matches;
      if (roundIndex === 0) {
        matches = Array.from({ length: round.matchCount }, (_, index) => ({
          top: slotHtml(bracket.slots[index * 2]), bottom: slotHtml(bracket.slots[index * 2 + 1])
        }));
      } else {
        matches = Array.from({ length: round.matchCount }, (_, index) => ({
          top: `<div class="tbc-team tbc-muted">Winner of ${prior[index * 2]}</div>`,
          bottom: `<div class="tbc-team tbc-muted">Winner of ${prior[index * 2 + 1]}</div>`
        }));
      }
      prior = matches.map((_, index) => `${round.name} ${index + 1}`);
      const blockSize = 2 ** (roundIndex + 1);
      return `<section class="tbc-round"><h3>${escapeHtml(round.name)}</h3><div class="tbc-round-body">${matches.map((match, index) => {
        const center = (index + 0.5) * blockSize * slotHeight;
        return `<div class="tbc-match" style="top:${Math.max(0, center - matchHeight / 2)}px">${match.top}${match.bottom}</div>`;
      }).join('')}</div></section>`;
    });
    columns.push(`<section class="tbc-round tbc-champion"><h3>Champion</h3><div class="tbc-round-body"><div class="tbc-match" style="top:${bracketHeight / 2 - 21}px"><div class="tbc-team">Winner of Final (2) 1</div></div></div></section>`);
    return `<div class="tbc-bracket" style="--tbc-bracket-height:${bracketHeight}px;zoom:${state.bracketZoom}">${columns.join('')}</div>`;
  }

  function renderBracketView() {
    if (state.data.recordsOnly) return `<div class="tbc-note">${escapeHtml(recordsOnlyNote)}</div>`;
    return `<div class="tbc-bracket-tools"><strong>Bracket</strong><button class="tbc-btn tbc-icon-btn" id="tbc-zoom-out" aria-label="Zoom out">−</button><span class="tbc-zoom-value">${Math.round(state.bracketZoom*100)}%</span><button class="tbc-btn tbc-icon-btn" id="tbc-zoom-in" aria-label="Zoom in">+</button><button class="tbc-btn" id="tbc-image">Export entire bracket image (SVG)</button><button class="tbc-btn" id="tbc-pdf">Print / Save PDF</button></div><div class="tbc-bracket-stage">${bracketSvg(state.data.entries,state.qualifierCount,state.bracketSize,state.displayMode,state.bracketZoom)}</div>`;
  }

  function projectedPairings(entries, qualifiers, size, roundIndex) {
    const bracket=buildBracket(entries,qualifiers,size);
    let field=bracket.slots.map(slot=>slot.entry);
    for(let r=0;r<roundIndex;r++) {
      const next=[];
      for(let i=0;i<field.length;i+=2) next.push(!field[i]?field[i+1]:!field[i+1]?field[i]:field[i].seed<field[i+1].seed?field[i]:field[i+1]);
      field=next;
    }
    return Array.from({length:field.length/2},(_,i)=>({top:field[2*i],bottom:field[2*i+1]}));
  }

  function renderPairings() {
    if (state.data.recordsOnly) return `<div class="tbc-note">${escapeHtml(recordsOnlyNote)}</div>`;
    const b=buildBracket(state.data.entries,state.qualifierCount,state.bracketSize);
    const index=Math.min(state.pairingRound,b.rounds.length-1);
    const label=e=>e?`${e.seed}. ${escapeHtml(viewLabel(e))}${e.uncertain?' ≈':''}`:'BYE';
    return `<label>Round <select class="tbc-select" id="tbc-pairing-round">${b.rounds.map((r,i)=>`<option value="${i}" ${i===index?'selected':''}>${escapeHtml(r.name)}</option>`).join('')}</select></label><p>${index?'Projection assumes the higher seed wins every earlier contested matchup. These are not posted pairings.':'Predicted opening elimination pairings. Byes advance automatically.'}</p><table class="tbc-pairings"><thead><tr><th>Match</th><th>Entry 1</th><th>Entry 2</th></tr></thead><tbody>${projectedPairings(state.data.entries,state.qualifierCount,state.bracketSize,index).map((m,i)=>`<tr><td>${i+1}</td><td>${label(m.top)}</td><td>${label(m.bottom)}</td></tr>`).join('')}</tbody></table>`;
  }

  function bracketSvg(entries, qualifiers, size, mode='code', scale=1) {
    const b=buildBracket(entries,qualifiers,size), col=390, slot=30, head=72, height=size*slot+head+16,width=b.rounds.length*col+20;
    const label=e=>e?`${e.seed}. ${mode==='name'?(e.name||e.code||e.label):(e.code||e.label||e.name)}${e.uncertain?' ≈':''}`:'BYE';
    let groups=b.slots.map(s=>s.entry?[s.entry]:[]),parts=[];
    for(let r=0;r<b.rounds.length;r++) {
      parts.push(`<text x="${r*col+12}" y="58" font-weight="bold">${escapeHtml(b.rounds[r].name)}</text>`);
      const next=[];
      for(let i=0;i<groups.length;i+=2) {
        const m=i/2, center=head+(m+.5)*2**(r+1)*slot,y=center-25,x=r*col+10;
        const describe=(g,k)=>!g.length?'BYE':g.length===1?label(g[0]):`Winner of ${b.rounds[r-1].name} #${k+1}`;
        parts.push(`<g><title>${escapeHtml(describe(groups[i],i)+' vs '+describe(groups[i+1],i+1))}</title><rect x="${x}" y="${y}" width="350" height="50" fill="${m%2?'#ededed':'#fff'}" stroke="#222"/><path d="M${x},${center}h350" stroke="#aaa"/><text x="${x+7}" y="${y+17}" textLength="${Math.max(1,Math.min(335,describe(groups[i],i).length*7))}" lengthAdjust="spacingAndGlyphs">${escapeHtml(describe(groups[i],i))}</text><text x="${x+7}" y="${y+42}" textLength="${Math.max(1,Math.min(335,describe(groups[i+1],i+1).length*7))}" lengthAdjust="spacingAndGlyphs">${escapeHtml(describe(groups[i+1],i+1))}</text></g>`);
        if(r<b.rounds.length-1){const target=head+(Math.floor(m/2)+.5)*2**(r+2)*slot;parts.push(`<path d="M${x+350},${center}H${x+370}V${target}H${x+col}" fill="none" stroke="#555"/>`);}
        next.push([...(groups[i]||[]),...(groups[i+1]||[])]);
      }
      groups=next;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width*scale}" height="${height*scale}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Complete predicted elimination bracket" style="background:white;font:13px Arial,sans-serif;color:black"><rect width="100%" height="100%" fill="white"/><text x="12" y="22" font-weight="bold">Predicted bracket: ${qualifiers} qualifiers / ${size} slots</text><text x="12" y="40">≈ uncertain seed; later rounds depend on winners.</text>${parts.join('')}</svg>`;
  }

  function exportCanvas(pdf=false) {
    const svg=bracketSvg(state.data.entries,state.qualifierCount,state.bracketSize,state.displayMode);
    if(pdf){const popup=window.open('','_blank');if(!popup)return;const size=svg.match(/width="([\d.]+)" height="([\d.]+)"/);popup.document.write(`<!doctype html><title>Bracket — Print / Save PDF</title><style>@page{size:${size[1]}px ${size[2]}px;margin:0}body{margin:0}button{margin:10px;padding:10px}@media print{button{display:none}svg{display:block}}</style><button onclick="window.print()">Print / Save as PDF (one page)</button>${svg}`);popup.document.close();return;}
    const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`tabroom-bracket-${state.ids.tournId}-${state.ids.eventId}.svg`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function renderPath() {
    if (state.data.recordsOnly) return `<div class="tbc-note">${escapeHtml(recordsOnlyNote)}</div>`;
    const options = state.data.entries.slice(0, state.qualifierCount).map((entry) => `<option value="${entry.seed}" ${entry.seed === state.selectedSeed ? 'selected' : ''}>${entry.seed}. ${escapeHtml(entry.label)}</option>`).join('');
    if (!state.selectedSeed) state.selectedSeed = state.data.entries[0]?.seed || null;
    const entry = state.data.entries.find((candidate) => candidate.seed === Number(state.selectedSeed));
    if (!entry) return '<div class="tbc-empty">Choose an entry to trace its path.</div>';
    const path = uncertainPath(entry,state.data.entries,state.qualifierCount,state.bracketSize,state.data.profile.inferred);
    return `<div style="margin-bottom:14px"><label><strong>Entry: </strong><select class="tbc-select" id="tbc-path-entry">${options}</select></label></div><div class="tbc-path">${path.map((step, index) => `
      <div class="tbc-path-step"><strong>${index + 1}. ${escapeHtml(step.round)}</strong>${step.opposing.length ? step.opposing.map((opponent) => `<span class="tbc-seed">${opponent.seed}</span> ${escapeHtml(opponent.label)}`).join('<br>') : '<span class="tbc-bye">Bye / no eligible opponent</span>'}</div>`).join('')}</div>`;
  }

  function uncertainPath(entry, entries, qualifiers, size, compareProtocols=false) {
    const bracket=buildBracket(entries,qualifiers,size),order=seedOrder(size),positions=new Map(order.map((seed,i)=>[seed,i]));
    const range=e=>e.uncertain&&e.tieRange?e.tieRange:compareProtocols&&e.candidateRange?e.candidateRange:[e.seed,e.seed];
    const seeds=e=>{const [a,b]=range(e);return Array.from({length:Math.max(0,Math.min(b,qualifiers)-a+1)},(_,i)=>a+i);};
    return bracket.rounds.map((round,r)=>{
      const targetSlots=new Set();
      for(const seed of seeds(entry)){const slot=positions.get(seed),half=2**r,start=Math.floor(slot/(half*2))*half*2,opposite=start+(slot-start<half?half:0);for(let i=opposite;i<opposite+half;i++)targetSlots.add(i);}
      const opposing=entries.filter(e=>e!==entry&&seeds(e).some(seed=>targetSlots.has(positions.get(seed)))).map(e=>({seed:e.seed,label:e.code||e.label||e.name}));
      return {round:round.name,opposing};
    });
  }

  function renderChecks() {
    const data=state.data,issues=data.audit?.issues||[],unstable=data.entries.filter(e=>e.candidateRange&&e.candidateRange[0]!==e.candidateRange[1]);
    return `<details style="margin:12px 14px;padding:10px;border:1px solid #aaa;background:white"><summary style="cursor:pointer;font-weight:700">Checks: ${issues.length} data issue(s) · ${unstable.length} entries vary across candidate rules</summary><p>${data.profile.inferred?'Unknown protocol: displayed seeds are one estimate.':'Configured event protocol is used. Alternative rules below are sensitivity checks, not equally likely predictions.'} Agreement across the tested rules does not prove a seed. Missing data can affect opponents too.</p><p>Rounds read: ${data.audit?.rounds.join(', ')||'none'}. Compared ${data.candidates?.length||0} protocols.</p><details><summary>Candidate rules</summary><ul>${(data.candidates||[]).map(c=>`<li>${escapeHtml(c.name)}</li>`).join('')}</ul></details>${issues.length?`<div style="max-height:240px;overflow:auto"><table class="tbc-pairings"><thead><tr><th>Entry</th><th>Check</th><th>Details</th></tr></thead><tbody>${issues.map(i=>`<tr><td>${escapeHtml(i.entry)}</td><td>${escapeHtml(i.type)}</td><td>${escapeHtml(i.detail)}</td></tr>`).join('')}</tbody></table></div>`:'<p>No detected data issues. This is not a guarantee of exact seeds.</p>'}<details><summary>Seed sensitivity</summary><div style="max-height:240px;overflow:auto"><table class="tbc-pairings"><tr><th>Entry</th><th>Displayed seed</th><th>Across tested rules</th></tr>${unstable.map(e=>`<tr><td>${escapeHtml(e.code||e.label)}</td><td>${e.seed}</td><td>${e.candidateRange[0]}–${e.candidateRange[1]}</td></tr>`).join('')}</table></div></details></details>`;
  }

  function elimFieldSize(label) {
    const text=clean(label).toLowerCase();
    if(/quad|round of 128/.test(text))return 128;
    if(/trip|round of 64/.test(text))return 64;
    if(/doub|dbl|round of 32/.test(text))return 32;
    if(/oct|round of 16/.test(text))return 16;
    if(/quar|round of 8\b/.test(text))return 8;
    if(/semi|sems|round of 4\b/.test(text))return 4;
    if(/\bfin(?:al)?s?\b|round of 2\b/.test(text))return 2;
    return null;
  }

  function parseElimPairs(doc, label) {
    const runoff=/\brunoffs?\b/i.test(label);
    const size=elimFieldSize(label);if(!size&&!runoff)return [];
    const pairs=[];
    for(const table of doc.querySelectorAll('table')){
      const header=table.querySelector('thead tr')||table.querySelector('tr');if(!header)continue;
      const headers=[...header.cells].map(c=>key(c.textContent));
      let a=headers.indexOf('aff'),b=headers.indexOf('neg');
      const room=headers.indexOf('room'),judging=headers.findIndex(h=>h==='judging'||h==='judges'||h==='judge');
      if((a<0||b<0)&&room>=0&&judging===room+3){a=room+1;b=room+2;}
      if(a<0||b<0)continue;
      const rows=table.tBodies.length?[...table.tBodies].flatMap(t=>[...t.rows]):[...table.rows].slice(1);
      for(const row of rows){if(row===header)continue;const code=i=>clean(row.cells[i]?.querySelector('a')?.textContent||row.cells[i]?.textContent);const left=code(a),right=code(b),bye=/^bye$/i;
        if(left&&right&&!bye.test(left)&&!bye.test(right))pairs.push({size,affCode:left,negCode:right});
        else if((room>=0&&bye.test(code(room)))||bye.test(left)||bye.test(right)){
          const entrant=[left,right].find(v=>v&&!bye.test(v));if(entrant)pairs.push({size,affCode:entrant,negCode:'BYE',bye:true});
        }}
    }
    if(runoff){
      const field=2*pairs.length;
      const participants=pairs.flatMap(p=>p.bye?[key(p.affCode)]:[key(p.affCode),key(p.negCode)]);
      if(!isPowerOfTwo(field)||field<2||new Set(participants).size!==participants.length)return [];
      return pairs.map(p=>({...p,size:field,runoff:true}));
    }
    return pairs;
  }

  function inferRunoffField(pairs,entries){
    const runoff=pairs.filter(p=>p.runoff);
    if(!runoff.length)return null;
    const sizes=new Set(runoff.map(p=>p.size)),size=runoff[0].size;
    const codes=runoff.flatMap(p=>p.bye?[key(p.affCode)]:[key(p.affCode),key(p.negCode)]);
    const roster=new Set(entries.map(e=>key(e.code)));
    if(sizes.size!==1||runoff.length!==size/2||codes.length!==new Set(codes).size||codes.some(c=>!roster.has(c)))return null;
    return {size,qualifiers:codes.length,matches:runoff.filter(p=>!p.bye).length,byes:runoff.filter(p=>p.bye).length};
  }

  function validateElimPairs(entries,pairs,qualifiers,size) {
    const order=seedOrder(size),positions=new Map(order.map((seed,i)=>[seed,i])),byCode=new Map();
    entries.forEach((e,i)=>{const code=key(e.code);if(!byCode.has(code))byCode.set(code,[]);byCode.get(code).push({entry:e,seed:i+1});});
    let matched=0;const conflicts=[],unknown=[];
    for(const pair of pairs){const a=byCode.get(key(pair.affCode)),b=byCode.get(key(pair.negCode));
      if(pair.bye){if(a?.length!==1||pair.size!==size){unknown.push(pair);continue;}if(a[0].seed<=qualifiers&&size+1-a[0].seed>qualifiers)matched++;else conflicts.push(pair);continue;}
      if(a?.length!==1||b?.length!==1||pair.size>size){unknown.push(pair);continue;}
      const as=a[0].seed,bs=b[0].seed,block=2*(size/pair.size),half=block/2,ap=positions.get(as),bp=positions.get(bs);
      const compatible=as<=qualifiers&&bs<=qualifiers&&Math.floor(ap/block)===Math.floor(bp/block)&&Math.floor(ap/half)!==Math.floor(bp/half);
      if(compatible)matched++;else conflicts.push(pair);
    }
    return {matched,conflicts,unknown,total:pairs.length};
  }

  // Conservative constraint propagation, not a unique-seed solver. Record
  // cohorts supply domains; posted opponents remove incompatible branches.
  // Never use the alphabetical order of a published pairing table as adjacency.
  function constrainPostedSeeds(entries,pairs,qualifiers,size) {
    const order=seedOrder(size),positions=new Map(order.map((s,i)=>[s,i]));
    const rows=entries.map(e=>{const wins=Number.isFinite(e.wins)?e.wins:null;
      const higher=wins===null?0:entries.filter(x=>Number.isFinite(x.wins)&&x.wins>wins).length;
      const count=wins===null?entries.length:entries.filter(x=>x.wins===wins||!Number.isFinite(x.wins)).length;
      return {code:e.code,wins,domain:Array.from({length:count},(_,i)=>higher+i+1)};});
    const byCode=new Map();rows.forEach(r=>{const k=key(r.code);byCode.set(k,byCode.has(k)?null:r);});
    const constraints=[],unknown=[];
    for(const p of pairs){const a=byCode.get(key(p.affCode)),b=byCode.get(key(p.negCode));if(p.bye){if(!a||p.size!==size){unknown.push(p);continue;}a.domain=a.domain.filter(s=>s<=qualifiers&&size+1-s>qualifiers);continue;}if(!a||!b||a===b||p.size>size){unknown.push(p);continue;}constraints.push({a,b,size:p.size});}
    let changed=true;
    while(changed){changed=false;
      const trim=(r,keep)=>{const next=r.domain.filter(keep);if(next.length!==r.domain.length){r.domain=next;changed=true;}};
      for(const c of constraints){const block=2*size/c.size,half=block/2;
        const compatible=(a,b)=>a!==b&&a<=qualifiers&&b<=qualifiers&&positions.has(a)&&positions.has(b)&&Math.floor(positions.get(a)/block)===Math.floor(positions.get(b)/block)&&Math.floor(positions.get(a)/half)!==Math.floor(positions.get(b)/half);
        trim(c.a,a=>c.b.domain.some(b=>compatible(a,b)));trim(c.b,b=>c.a.domain.some(a=>compatible(a,b)));
      }
      const singles=rows.filter(r=>r.domain.length===1);
      for(const r of rows)if(r.domain.length>1)trim(r,s=>!singles.some(x=>x!==r&&x.domain[0]===s));
    }
    const singletonCounts=new Map();for(const r of rows)if(r.domain.length===1)singletonCounts.set(r.domain[0],(singletonCounts.get(r.domain[0])||0)+1);
    return {rows,unknown,contradiction:rows.some(r=>!r.domain.length)||[...singletonCounts.values()].some(n=>n>1),checked:constraints.length};
  }

  function solvePossibleLayout(entries,pairs,qualifiers,size,limit=20000) {
    const constraint=constrainPostedSeeds(entries,pairs,qualifiers,size);
    if(constraint.contradiction||constraint.unknown.length)return {reason:'Conflicting or unrecognized published entries; no example generated.'};
    const rows=constraint.rows.filter(r=>r.domain.some(s=>s<=qualifiers));
    if(rows.length!==qualifiers)return {reason:'The break cutoff is ambiguous. Set the qualifier count to a complete record cohort first.'};
    const positions=new Map(seedOrder(size).map((s,i)=>[s,i])),assigned=new Map(),used=new Set();let nodes=0;
    const fits=(r,s)=>pairs.every(p=>{if(p.bye)return true;const k=key(r.code),other=k===key(p.affCode)?key(p.negCode):k===key(p.negCode)?key(p.affCode):null;if(!other||!assigned.has(other))return true;const t=assigned.get(other),block=2*size/p.size,half=block/2;return Math.floor(positions.get(s)/block)===Math.floor(positions.get(t)/block)&&Math.floor(positions.get(s)/half)!==Math.floor(positions.get(t)/half);});
    function search(){if(++nodes>limit)return false;if(assigned.size===rows.length)return true;let chosen,options;
      for(const r of rows){if(assigned.has(key(r.code)))continue;const possible=r.domain.filter(s=>s<=qualifiers&&!used.has(s)&&fits(r,s));if(!possible.length)return false;if(!options||possible.length<options.length){chosen=r;options=possible;}}
      for(const s of options){assigned.set(key(chosen.code),s);used.add(s);if(search())return true;assigned.delete(key(chosen.code));used.delete(s);if(nodes>limit)break;}return false;
    }
    if(!search())return {reason:nodes>limit?'Search limit reached; no conclusion about whether a layout exists.':'No layout satisfies these record and pairing assumptions.'};
    const result=entries.filter(e=>assigned.has(key(e.code))).map(e=>({...e,seed:assigned.get(key(e.code)),uncertain:true})).sort((a,b)=>a.seed-b.seed);
    const validation=validateElimPairs(result,pairs,qualifiers,size);
    const winOrder=result.every((e,i)=>!i||!Number.isFinite(e.wins)||!Number.isFinite(result[i-1].wins)||result[i-1].wins>=e.wins);
    const full= result.length===qualifiers&&result.every((e,i)=>e.seed===i+1);
    if(!full||!winOrder||validation.matched!==pairs.length||validation.conflicts.length||validation.unknown.length)return {reason:'Generated layout failed the final record/pairing check; no bracket is displayed.'};
    return {entries:result,nodes,validation,winOrder};
  }


  function generatedOpeningTable(entries,pairs,qualifiers,size){
    const bracket=buildBracket(entries,qualifiers,size);
    const label=slot=>slot.bye?'BYE':slot.entry?`${slot.seed}. ${slot.entry.code} (${slot.entry.wins??'?'} wins)`:'Unknown entry';
    const observed=new Set(pairs.filter(p=>p.size===size).map(p=>[key(p.affCode),key(p.negCode)].sort().join(':')));
    const lines=[];
    for(let i=0;i<bracket.slots.length;i+=2){const a=bracket.slots[i],b=bracket.slots[i+1];const signature=[key(a.bye?'BYE':a.entry?.code),key(b.bye?'BYE':b.entry?.code)].sort().join(':');lines.push(`<tr><td>${escapeHtml(label(a))}</td><td>${escapeHtml(label(b))}</td><td>${observed.has(signature)?'Posted':'Not published'}</td></tr>`);}
    return '<table class="tbc-table"><thead><tr><th>Entry 1</th><th>Entry 2</th><th>Evidence</th></tr></thead><tbody>'+lines.join('')+'</tbody></table>';
  }

  async function checkPostedOutrounds() {
    if (state.loading || !state.data) return;
    const data = state.data;
    const mount = document.getElementById(APP_ID)?.shadowRoot;
    const button = mount?.querySelector('#tbc-check-outrounds');
    if (data.checkingOutrounds) return;
    data.checkingOutrounds = true;
    if (button) button.disabled = true;
    const status = mount?.querySelector('#tbc-evidence-status');
    if (status) status.textContent = 'Reading posted outround pairings…';
    try {
      const collect=(doc,base)=>[...doc.querySelectorAll('a[href]')].map(a=>({href:new URL(a.getAttribute('href'),base).href,label:clean(a.textContent)})).filter(a=>new URL(a.href).origin===location.origin&&new URL(a.href).searchParams.get('tourn_id')===String(state.ids.tournId));
      const links=collect(document,location.href).filter(a=>/round_results\.mhtml|postings\/rounds?\.mhtml/.test(a.href)&&(elimFieldSize(a.label)||/\brunoffs?\b/i.test(a.label)));
      const postingErrors=[];
      try{
        const index=collect(document,location.href).find(a=>/postings\/index\.mhtml/.test(a.href));
        if(index){const indexUrl=new URL(index.href);if(state.ids.eventId)indexUrl.searchParams.set('event_id',state.ids.eventId);const doc=await fetchDocument(indexUrl.href);links.push(...collect(doc,indexUrl.href).filter(a=>/postings\/rounds?\.mhtml/.test(a.href)&&(elimFieldSize(a.label)||/\brunoffs?\b/i.test(a.label))));}
      }catch(error){postingErrors.push('Pairings index: '+error.message);}
      const manual=document.getElementById(APP_ID)?.shadowRoot?.querySelector('#tbc-posting-url')?.value.trim();
      if(manual){try{const url=new URL(manual);if(url.origin!==location.origin||url.searchParams.get('tourn_id')!==String(state.ids.tournId)||!url.pathname.includes('/postings/'))throw new Error('Use a same-tournament Tabroom pairings URL');const label=document.getElementById(APP_ID).shadowRoot.querySelector('#tbc-posting-stage').value;links.push({href:url.href,label,manual:true});}catch(error){postingErrors.push(error.message);}}
      const roster=new Set(state.data.entries.map(e=>key(e.code)));
      const seen=new Set(),pairs=[],errors=postingErrors;
      for(const link of links){if(seen.has(link.href))continue;seen.add(link.href);try{const found=parseElimPairs(await fetchDocument(link.href),link.label);
        if(/\brunoffs?\b/i.test(link.label)&&!found.length)errors.push('Runoff: incomplete or ambiguous posting; cannot infer nominal field size.');
        if(/postings\//.test(link.href)&&!link.manual&&found.some(p=>!roster.has(key(p.affCode))||(!p.bye&&!roster.has(key(p.negCode)))))continue;
        for(const p of found){const signature=[p.size,...[key(p.affCode),key(p.negCode)].sort()].join(':');if(!pairs.some(q=>[q.size,...[key(q.affCode),key(q.negCode)].sort()].join(':')===signature))pairs.push(p);}
        }catch(error){errors.push(`${link.label}: ${error.message}`);}}
      if (!state.loading && data === state.data) {
        data.elimEvidence = {pairs, errors, runoff:inferRunoffField(pairs,data.entries)};
      }
    } catch (error) {
      if (!state.loading && data === state.data) data.elimEvidence = {pairs:[], errors:[error.message]};
    } finally {
      data.checkingOutrounds = false;
      if (!state.loading && data === state.data) render();
    }
  }

  function renderElimEvidenceSummary() {
    const evidence=state.data.elimEvidence;
    if(evidence)evidence.results=[{name:'Displayed prediction',entries:state.data.entries},...state.data.candidates].map(c=>({name:c.name,...validateElimPairs(c.entries,evidence.pairs,state.qualifierCount,state.bracketSize)}));
    return `<section style="border:1px solid #aaa;padding:12px;margin-bottom:16px"><strong>Posted outround cross-check</strong><p>Tests whether observed opponents occupy compatible branches. This assumes a fixed bracket; reseeding, school protection or missing entries may cause conflicts. Matching one round does not prove exact seeds.</p><details><summary>Optional: paste a posted pairing URL</summary><input id="tbc-posting-url" type="url" placeholder="Tabroom pairings URL" style="width:100%;max-width:480px"><select id="tbc-posting-stage"><option>Runoff</option><option>Trips</option><option>Doubles</option><option>Octos</option><option>Quarters</option><option>Semis</option><option>Finals</option></select></details><button class="tbc-btn" id="tbc-check-outrounds" ${state.data.checkingOutrounds?'disabled':''}>Check posted outrounds</button><span id="tbc-evidence-status" role="status"></span>${evidence?`<p>${evidence.pairs.length} posted matches / explicit byes read. ${evidence.runoff?`Runoff: ${evidence.runoff.matches} debates, ${evidence.runoff.byes} byes, ${evidence.runoff.qualifiers} posted participants. A complete fixed-bracket opening would use ${evidence.runoff.size} slots. <button class="tbc-btn" id="tbc-use-runoff">Use runoff field &amp; generate bracket</button>`:''} ${evidence.errors.map(escapeHtml).join('; ')}</p><table class="tbc-pairings"><tr><th>Possible rule set</th><th>Compatible</th><th>Conflicts</th><th>Uncheckable</th></tr>${evidence.results.map(r=>`<tr><td>${escapeHtml(r.name)}</td><td>${r.matched}/${r.total}</td><td>${r.conflicts.length}</td><td>${r.unknown.length}</td></tr>`).join('')}</table><p>${!evidence.pairs.length?'No supported published outround tables were found.':'Rows with no conflicts remain possible under the fixed-bracket assumption; none is selected automatically.'}</p><details><summary>Observed matchups / conflicts</summary>${evidence.results.map(r=>`<p><strong>${escapeHtml(r.name)}</strong>: ${r.conflicts.map(p=>escapeHtml(p.affCode+' vs '+p.negCode)).join('; ')||'No conflicts among checked pairs'}</p>`).join('')}</details>`:''}</section>`;
  }

  function renderElimEvidence() {
    const summary=renderElimEvidenceSummary(),evidence=state.data.elimEvidence;if(!evidence?.pairs.length)return summary;
    const constrained=constrainPostedSeeds(state.data.entries,evidence.pairs,state.qualifierCount,state.bracketSize);
    const choices=[{name:'Displayed prediction',entries:state.data.entries},...state.data.candidates];
    const survivors=(state.data.recordsOnly?[]:evidence.results).map((r,i)=>({...r,index:i})).filter(r=>r.total>0&&!r.conflicts.length&&!r.unknown.length);
    const selected=survivors.find(r=>String(r.index)===state.possibleRule);
    const range=r=>r.domain.length===1?String(r.domain[0]):r.domain.length?`${r.domain[0]}–${r.domain.at(-1)} (${r.domain.length} possible)`:'CONFLICT';
    const involved=new Set(evidence.pairs.flatMap(p=>[key(p.affCode),key(p.negCode)]));
    return summary+`<section style="border:1px solid #aaa;padding:12px"><strong>Possible bracket preview</strong><p>${constrained.contradiction?'Posted pairings conflict with the record/field assumptions. Check the qualifier count, missing entries and protection/reseeding rules.':`${constrained.checked} posted matchups constrain record-based seed ranges. ${survivors.length} tested layouts fit all observed pairs.`} These are conservative possibilities, not confirmed seeds. Unpublished match order is unknown; adjacent rows on Tabroom are not assumed to feed each other.</p><button class="tbc-btn" id="tbc-generate-possible">Generate one possible bracket</button><p>This constructs an example from records and posted opponents. Its unconfirmed seeds and future opponents are illustrative, not predictions.</p><label>Preview a compatible layout <select class="tbc-select" id="tbc-possible-rule"><option value="">Choose…</option>${survivors.map(r=>`<option value="${r.index}" ${selected?.index===r.index?'selected':''}>${escapeHtml(r.name)}</option>`).join('')}</select></label>${!survivors.length?'<p>No tested layout fits every pair. The constraints below still help, but this does not prove no valid bracket exists.</p>':''}<details><summary>Posted opponents and possible seeds</summary><table class="tbc-pairings"><tr><th>Entry</th><th>Possible seeds from records + pairings</th><th>Posted opponent</th></tr>${constrained.rows.filter(r=>involved.has(key(r.code))||r.domain.length===1).map(r=>`<tr><td>${escapeHtml(r.code)}</td><td>${range(r)}</td><td>${escapeHtml(evidence.pairs.filter(p=>key(p.affCode)===key(r.code)||key(p.negCode)===key(r.code)).map(p=>key(p.affCode)===key(r.code)?p.negCode:p.affCode).join('; '))||'Not shown (a bye is not confirmed)'}</td></tr>`).join('')}</table></details>${selected?`<p>One possible layout under ${escapeHtml(selected.name)}. Posted matches agree; future opponents depend on winners and unresolved seeds.</p><div style="overflow:auto;max-height:65vh">${bracketSvg(choices[selected.index].entries.map((e,i)=>({...e,seed:i+1,uncertain:true})),state.qualifierCount,state.bracketSize,state.displayMode,0.65)}</div>`:''}</section>`;
  }

  function render() {
    const host = document.getElementById(APP_ID);
    const root = host?.shadowRoot?.querySelector('.tbc-mount');
    if (!host || !root) return;
    const ids = state.ids || extractIds();
    const bracketOptions = [2, 4, 8, 16, 32, 64, 128, 256]
      .filter((size) => size <= Math.max(128, nextPowerOfTwo(state.data?.entries.length || 2)))
      .map((size) => `<option value="${size}" ${size === state.bracketSize ? 'selected' : ''}>${size}</option>`).join('');
    root.innerHTML = `<div class="tbc-overlay"><div class="tbc-shell">
      <header class="tbc-head"><div class="tbc-title"><h2>Tabroom Bracket Cracker</h2><p>Tournament ${escapeHtml(ids.tournId || '?')} · Event ${escapeHtml(ids.eventId || '?')} · v${VERSION}</p></div><div class="tbc-spacer"></div><div class="tbc-head-actions"><button class="tbc-btn tbc-close" id="tbc-refresh"><span class="tbc-refresh-label">Refresh data</span><span aria-hidden="true"> ↻</span></button><button class="tbc-btn tbc-close tbc-icon-btn" id="tbc-close" aria-label="Close">×</button></div></header>
      <div class="tbc-toolbar"><div class="tbc-toolbar-main">${state.data ? `<nav class="tbc-tabs"><button class="tbc-tab ${state.activeTab === 'seeds' ? 'active' : ''}" data-tab="seeds">Seed List</button><button class="tbc-tab ${state.activeTab === 'bracket' ? 'active' : ''}" data-tab="bracket">Bracket</button><button class="tbc-tab ${state.activeTab === 'path' ? 'active' : ''}" data-tab="path">Find My Path</button></nav><div class="tbc-settings"><label class="tbc-break-label">Bracket <select class="tbc-select" id="tbc-bracket-size">${bracketOptions}</select></label><label class="tbc-break-label">Qualifiers <input class="tbc-select tbc-break-input" id="tbc-qualifier-count" type="number" min="2" max="${Math.min(state.data.entries.length, state.bracketSize)}" step="1" value="${state.qualifierCount}"></label>${state.data.winningRecordBreak && state.data.winningRecordBreak.size !== state.qualifierCount ? `<button class="tbc-btn" id="tbc-winning-break">Use ${escapeHtml(state.data.winningRecordBreak.label)} (${state.data.winningRecordBreak.size})</button>` : ''}<details class="tbc-download-menu"><summary class="tbc-btn">Export ▾</summary><div class="tbc-download-pop"><button class="tbc-btn" id="tbc-download-html">Shareable HTML</button><button class="tbc-btn" id="tbc-download-csv">CSV</button><button class="tbc-btn" id="tbc-download-excel">Excel</button></div></details></div>` : ''}</div></div>
      <main class="tbc-content ${state.activeTab === 'bracket' && state.data ? 'tbc-bracket-content' : ''}">${state.loading ? '<div class="tbc-empty"><div class="tbc-loader"></div>Calculating from prelim records and round ballots…</div>' : state.errors.length ? `<div class="tbc-note tbc-error"><strong>Could not build the bracket.</strong><br>${state.errors.map(escapeHtml).join('<br>')}<br><br>Tip: log into Tabroom, open this event’s “Prelim Records” page, then press Refresh data.</div>` : !state.data ? '<div class="tbc-empty">No data loaded.</div>' : `<div class="tbc-note"><span class="tbc-pill tbc-${state.data.confidence}">${state.data.confidence}</span> <strong>${state.qualifierCount} qualifiers</strong> · ${state.bracketSize}-slot bracket · ${state.bracketSize - state.qualifierCount} bye${state.bracketSize - state.qualifierCount === 1 ? '' : 's'} · ${escapeHtml(state.data.profile.name)}<details class="tbc-method"><summary>Calculation details</summary><div>${escapeHtml(state.data.explanation)}</div></details></div>${state.activeTab === 'seeds' ? renderSeedList() : state.activeTab === 'bracket' ? renderBracketView() : renderPath()}`}</main>
    </div></div>`;
    if(state.data) {
      root.querySelector('.tbc-tabs')?.insertAdjacentHTML('beforeend',`<button class="tbc-tab ${state.activeTab==='checks'?'active':''}" data-tab="checks">Checks (${state.data.audit?.issues.length||0})</button>`);
      if(state.activeTab==='path'){
        const entry=state.data.entries.find(e=>e.seed===Number(state.selectedSeed));
        if(entry)root.querySelector('.tbc-path')?.insertAdjacentHTML('afterbegin',`<div class="tbc-note">Displayed seed: <strong>${entry.seed}</strong>${entry.uncertain?` · Possible seed range: <strong>${entry.tieRange[0]}–${entry.tieRange[1]}</strong>`:''}. Opponents below include uncertainty from the available data${state.data.profile.inferred?' and tested protocols':''}; these are conservative possibilities, not probabilities.${entry.tieRange?.[1]>state.qualifierCount?' This range crosses the break cutoff; qualification is uncertain.':''}</div>`);
      }
      root.querySelector('.tbc-tabs')?.insertAdjacentHTML('beforeend',`<button class="tbc-tab ${state.activeTab==='pairings'?'active':''}" data-tab="pairings">Round pairings</button>`);
      root.querySelector('.tbc-settings')?.insertAdjacentHTML('afterbegin',`<label class="tbc-break-label">Show <select class="tbc-select" id="tbc-display"><option value="code" ${state.displayMode==='code'?'selected':''}>School codes</option><option value="name" ${state.displayMode==='name'?'selected':''}>Names</option></select></label>`);
      root.querySelector('.tbc-tabs')?.insertAdjacentHTML('beforeend','<button class="tbc-tab '+(state.activeTab==='speakers'?'active':'')+'" data-tab="speakers">Speaker Awards</button>');
      if(state.activeTab==='speakers')root.querySelector('.tbc-content').innerHTML=renderSpeakerAwards();
      if(state.activeTab==='pairings') root.querySelector('.tbc-content').innerHTML=renderPairings();
      if(state.activeTab==='checks'){
        root.querySelector('.tbc-content').innerHTML=renderElimEvidence()+renderChecks();
        const generated=state.data.elimEvidence?.generated;
        if(generated){const current=generated.qualifiers===state.qualifierCount&&generated.size===state.bracketSize;
          root.querySelector('.tbc-content').insertAdjacentHTML('afterbegin',`<section><h3>Illustrative possible bracket</h3><p>${current?escapeHtml(generated.reason||`Verified: ${generated.validation.matched}/${generated.validation.total} posted matches and byes; wins in descending order. Exact seeds and future opponents are not confirmed; other layouts can fit too.`):'Bracket settings changed. Generate again.'}</p>${current&&generated.entries?`<details open><summary>Verified opening pairings</summary>${generatedOpeningTable(generated.entries,state.data.elimEvidence.pairs,state.qualifierCount,state.bracketSize)}</details><div style="overflow:auto;max-height:65vh">${bracketSvg(generated.entries,state.qualifierCount,state.bracketSize,state.displayMode,0.65).replace('Predicted bracket:', 'Illustrative possible bracket:')}</div>`:''}</section>`);
        }
      }
    }
    root.querySelector('#tbc-speaker-mode')?.addEventListener('change',e=>{state.speakerMode=e.target.value;render();});
    root.querySelector('#tbc-speaker-metric')?.addEventListener('change',e=>{state.speakerMetric=e.target.value;render();});
    root.querySelector('#tbc-check-outrounds')?.addEventListener('click',checkPostedOutrounds);
    root.querySelector('#tbc-use-runoff')?.addEventListener('click',()=>{const r=state.data.elimEvidence?.runoff;if(r){state.bracketSize=r.size;state.qualifierCount=r.qualifiers;state.data.elimEvidence.generated={...solvePossibleLayout(state.data.entries,state.data.elimEvidence.pairs,r.qualifiers,r.size),qualifiers:r.qualifiers,size:r.size};render();}});
    root.querySelector('#tbc-generate-possible')?.addEventListener('click',()=>{state.data.elimEvidence.generated={...solvePossibleLayout(state.data.entries,state.data.elimEvidence.pairs,state.qualifierCount,state.bracketSize),qualifiers:state.qualifierCount,size:state.bracketSize};render();});
    root.querySelector('#tbc-possible-rule')?.addEventListener('change',event=>{state.possibleRule=event.target.value;render();});
    root.querySelector('#tbc-display')?.addEventListener('change',event=>{state.displayMode=event.target.value;render();});
    root.querySelector('#tbc-pairing-round')?.addEventListener('change',event=>{state.pairingRound=Number(event.target.value);render();});
    root.querySelector('#tbc-image')?.addEventListener('click',()=>exportCanvas());
    root.querySelector('#tbc-pdf')?.addEventListener('click',()=>exportCanvas(true));
    root.querySelector('#tbc-close')?.addEventListener('click', () => host.remove());
    root.querySelector('#tbc-refresh')?.addEventListener('click', loadData);
    root.querySelectorAll('[data-tab]').forEach((button) => button.addEventListener('click', () => { state.activeTab = button.dataset.tab; render(); }));
    root.querySelector('#tbc-bracket-size')?.addEventListener('change', (event) => {
      state.bracketSize = Number(event.target.value);
      state.qualifierCount = Math.min(state.qualifierCount, state.bracketSize);
      state.selectedSeed = Math.min(state.selectedSeed || 1, state.qualifierCount);
      render();
    });
    root.querySelector('#tbc-qualifier-count')?.addEventListener('change', (event) => {
      state.qualifierCount = Math.max(2, Math.min(state.data.entries.length, state.bracketSize, Number(event.target.value) || state.qualifierCount));
      state.selectedSeed = Math.min(state.selectedSeed || 1, state.qualifierCount);
      render();
    });
    root.querySelector('#tbc-winning-break')?.addEventListener('click', () => {
      state.qualifierCount = state.data.winningRecordBreak.size;
      state.bracketSize = nextPowerOfTwo(state.qualifierCount);
      render();
    });
    root.querySelector('#tbc-download-excel')?.addEventListener('click', downloadExcelWorkbook);
    root.querySelector('#tbc-download-csv')?.addEventListener('click', downloadCsv);
    root.querySelector('#tbc-download-html')?.addEventListener('click', () => saveShareFile('html'));
    root.querySelector('#tbc-share-html')?.addEventListener('click', () => saveShareFile('html'));
    root.querySelector('#tbc-share-txt')?.addEventListener('click', () => saveShareFile('txt'));
    root.querySelector('#tbc-share-entry')?.addEventListener('change', (event) => {state.selectedSeed=Number(event.target.value);});
    root.querySelector('#tbc-copy-path')?.addEventListener('click', async () => {
      const entry=state.data.entries.find(entry=>entry.seed===Number(root.querySelector('#tbc-share-entry')?.value));
      if (!entry) return;
      const bracket=buildBracket(state.data.entries,state.qualifierCount,state.bracketSize);
      const text=[`Tournament ${state.ids?.tournId} / ${state.ids?.eventId}: ${entry.seed}. ${entry.label}`, 'Predicted path — later opponents depend on winners; uncertain seeds may change it.', ...(entry.uncertain?['WARNING: seed uncertain.']:[]), ...findPath(entry,bracket).map((step,index)=>`${step.round}: ${step.opposing.length?(index?'Possible: ':'')+step.opposing.map(o=>`${o.seed}. ${o.label}`).join(' OR '):'BYE — advance'}`)].join('\n');
      try {await navigator.clipboard.writeText(text); root.querySelector('#tbc-copy-status').textContent='Copied';}
      catch {const box=document.createElement('textarea');box.value=text;box.className='tbc-readable';root.querySelector('.tbc-content').prepend(box);box.focus();box.select();root.querySelector('#tbc-copy-status').textContent='Press Ctrl+C to copy';}
    });
    root.querySelector('#tbc-zoom-out')?.addEventListener('click', () => { state.bracketZoom = Math.max(0.5, state.bracketZoom - 0.1); render(); });
    root.querySelector('#tbc-zoom-in')?.addEventListener('click', () => { state.bracketZoom = Math.min(1.3, state.bracketZoom + 0.1); render(); });
    root.querySelector('#tbc-zoom-reset')?.addEventListener('click', () => { state.bracketZoom = state.bracketSize >= 128 ? 0.65 : state.bracketSize >= 64 ? 0.8 : 1; render(); });
    root.querySelector('#tbc-path-entry')?.addEventListener('change', (event) => { state.selectedSeed = Number(event.target.value); render(); });
  }

  async function loadData() {
    if (state.loading) return;
    state.loading = true;
    state.errors = [];
    state.ids = extractIds();
    render();
    try {
      const candidates = discoverUrls(document, state.ids);
      const reports = [];
      const publishedAwards = [];
      const roundBallots = [];
      const failures = [];
      for (const candidate of candidates) {
        try {
          const doc = await fetchDocument(candidate.href);
          reports.push(...parseResultDocument(doc, candidate.href));
          if (/speaker awards?/i.test(candidate.label) || [...doc.querySelectorAll('h3,h4,h5')].some(h=>/speaker awards?/i.test(h.textContent))) {
            for(const [i,table] of [...doc.querySelectorAll('table')].entries()){
              const report=parseTable(table,candidate.href,i,true);
              if(report&&report.columns.seed>=0&&report.entries.some(e=>Number.isInteger(e.awardPlace)))publishedAwards.push(report);
            }
          }
          roundBallots.push(...parseRoundResultDocument(doc, candidate.href, candidate.label));
        } catch (error) {
          failures.push(`${candidate.label || candidate.href}: ${error.message}`);
        }
      }
      state.data = analyzeReports(reports, roundBallots, state.ids);
      state.data.publishedAwards = publishedAwards.sort((a,b)=>b.entries.length-a.entries.length)[0] || null;
      const seenRounds = [...new Set(roundBallots.map((ballot) => ballot.round))].sort((a,b) => a-b);
      const expectedRounds = Math.max(0, ...state.data.entries.map((entry) => entry.wins ?? 0), ...seenRounds);
      const absentRounds = Array.from({length: expectedRounds}, (_,index) => index+1).filter((round) => !seenRounds.includes(round));
      state.data.explanation += ` Read ${seenRounds.length} prelim round page(s): ${seenRounds.join(', ') || 'none'}.`;
      if (absentRounds.length) {
        state.data.confidence = 'low';
        state.data.explanation += ` Missing round pages: ${absentRounds.join(', ')}. Seed order is incomplete; check published round labels and access.`;
      }
      state.data.winningRecordBreak = inferWinningRecordBreak(state.data.entries);
      state.qualifierCount = state.data.profile.qualifiers || state.data.winningRecordBreak?.size || inferBreakSize(state.data.entries.length);
      state.bracketSize = nextPowerOfTwo(state.qualifierCount);
      state.bracketZoom = state.bracketSize >= 128 ? 0.65 : state.bracketSize >= 64 ? 0.8 : 1;
      if (state.data.profile.qualifiers) state.data.explanation += ` This validated event uses ${state.qualifierCount} qualifiers in a ${state.bracketSize}-slot bracket.`;
      else if (state.data.winningRecordBreak) state.data.explanation += ` The record cutoff includes all ${state.data.winningRecordBreak.label} entries (${state.qualifierCount}) in a ${state.bracketSize}-slot bracket.`;
      state.selectedSeed = state.data.entries[0]?.seed || null;
      if (!state.ids.eventId) state.data.explanation += ' Event ID was not visible in this page URL; only directly linked reports were used.';
      if (failures.length && reports.length) state.data.explanation += ` ${failures.length} linked page(s) could not be read.`;
    } catch (error) {
      state.data = null;
      state.errors = [error.message];
    } finally {
      state.loading = false;
      render();
    }
  }

  function openApp() {
    let host = document.getElementById(APP_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = APP_ID;
      host.style.cssText = 'position:fixed;inset:0;z-index:2147483646;display:block;font-family:Inter,ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif!important;font-size:16px!important;line-height:1.4!important;color:#172033!important;';
      const shadowRoot = host.attachShadow({ mode: 'open' });
      injectStyles(shadowRoot);
      const mount = document.createElement('div');
      mount.className = 'tbc-mount';
      shadowRoot.append(mount);
      document.body.append(host);
    }
    loadData();
  }

  function init() {
    if (document.getElementById(BUTTON_ID)) return;
    const host = document.createElement('div');
    host.id = BUTTON_ID;
    host.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483645;display:block;font-family:Inter,ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif!important;font-size:16px!important;line-height:1.4!important;color:#172033!important;';
    const shadowRoot = host.attachShadow({ mode: 'open' });
    injectStyles(shadowRoot);
    const button = document.createElement('button');
    button.id = 'tbc-launch-button';
    button.type = 'button';
    button.textContent = 'Crack Bracket';
    button.title = 'Build a bracket from this event’s published results';
    button.addEventListener('click', openApp);
    shadowRoot.append(button);
    document.body.append(host);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
