import { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { addDaysKey, collectAllEntries, dateFromKey, labelOfDate, pad2 } from '../../lib/diaryStorage';
import type { DiaryEntry } from '../../types/diary';

/**
 * 📤 일기 내보내기 시트 (Step 3 · index.html #exportBackdrop · #calPickBackdrop 이관)
 *
 *  · 📝 전체 텍스트 복사 · 📄 .txt 저장 · 💾 JSON 백업
 *  · 📆 내일 캘린더에 넣기 — 3번째 줄(내일의 우선순위)을 내일 08:30–09:00 KST 일정으로
 *      🍎 Apple/기본 캘린더(.ics) · 🗓 Google 캘린더 (서버 전송 0 · 전부 기기 안에서 만든다)
 */
export interface ExportSheetProps {
  open: boolean;
  onClose: () => void;
  activeDateKey: string;
  today: string;
  lines: [string, string, string];
  flush: () => void;
}

function icsEscape(s: string): string {
  return String(s == null ? '' : s)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

function icsOctets(s: string): number {
  return new TextEncoder().encode(s).length;
}

function foldIcsLine(line: string): string {
  // RFC 5545 — 75 옥텟 초과 시 접기 (UTF-8 안전하게 코드포인트 단위로)
  // 한글은 1자가 3옥텟이라 length(UTF-16 코드 단위)가 아닌 실제 옥텟 수로 판정한다(PR #45).
  if (icsOctets(line) <= 75) return line;
  const out: string[] = [];
  let chunk = '';
  let bytes = 0;
  for (const ch of Array.from(line)) {
    const b = new TextEncoder().encode(ch).length;
    if (bytes + b > 74) {
      out.push(chunk);
      chunk = ' ' + ch;
      bytes = 1 + b;
    } else {
      chunk += ch;
      bytes += b;
    }
  }
  if (chunk) out.push(chunk);
  return out.join('\r\n');
}

function stampUtc(d: Date): string {
  return (
    d.getUTCFullYear() +
    pad2(d.getUTCMonth() + 1) +
    pad2(d.getUTCDate()) +
    'T' +
    pad2(d.getUTCHours()) +
    pad2(d.getUTCMinutes()) +
    pad2(d.getUTCSeconds()) +
    'Z'
  );
}

function buildTextExport(entries: DiaryEntry[]): string {
  if (!entries.length) return '';
  return entries
    .map((item) => {
      const body = item.lines
        .filter(Boolean)
        .map((ln, idx) => idx + 1 + '. ' + ln)
        .join('\n');
      return '■ ' + item.label + '\n' + body;
    })
    .join('\n\n');
}

function triggerDownload(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * 3번째 줄(내일의 우선순위)을 일정 제목·메모로 나눈다 (PR #45 — 다중 줄 보존).
 *  · 첫 비어 있지 않은 줄 → 일정 제목(SUMMARY / text)
 *  · 2행 이후에 빈 줄 외의 내용이 있으면 전체 3번째 줄을 `우선순위:` 블록으로
 *    DESCRIPTION / details 에 그대로 넣어 어떤 줄도 유실되지 않게 한다.
 */
function priorityParts(lines: [string, string, string]) {
  const l1 = (lines[0] || '').trim();
  const l2 = (lines[1] || '').trim();
  const l3 = (lines[2] || '').trim();
  const rawLines = l3 ? l3.split(/\r?\n/) : [];
  const firstIdx = rawLines.findIndex((ln) => ln.trim().length > 0);
  const firstLine = firstIdx >= 0 ? rawLines[firstIdx].trim() : '';
  const title = firstLine || '내일의 우선순위';
  const extraCount = firstIdx >= 0 ? rawLines.slice(firstIdx + 1).filter((ln) => ln.trim().length > 0).length : 0;
  const hasMore = extraCount > 0;
  const memo: string[] = [];
  if (l1) memo.push('마음에 남은 것: ' + l1);
  if (l2) memo.push('감사한 것: ' + l2);
  if (hasMore) memo.push('우선순위:\n' + l3);
  return { title, memo, l3, firstLine, extraCount, hasMore };
}

function priorityPreview(firstLine: string, extraCount: number): string {
  // 1줄이면 기존과 동일 — 2행 이상(빈 줄 제외)일 때만 `외 N줄` 을 붙인다.
  return extraCount > 0 ? `「${firstLine}」 외 ${extraCount}줄` : `「${firstLine}」`;
}

function buildPriorityIcs(lines: [string, string, string], sourceDateKey: string): string {
  const { title, memo } = priorityParts(lines);
  const nextKey = addDaysKey(sourceDateKey, 1);
  const ymd = nextKey.replace(/-/g, '');
  const now = new Date();
  const uid = 'tld-' + nextKey + '-' + now.getTime().toString(36) + '@three-lines-diary';
  const rows = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ThreeLinesDiary//Priority//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-TIMEZONE:Asia/Seoul',
    'BEGIN:VEVENT',
    'UID:' + uid,
    'DTSTAMP:' + stampUtc(now),
    'DTSTART;TZID=Asia/Seoul:' + ymd + 'T083000',
    'DTEND;TZID=Asia/Seoul:' + ymd + 'T090000',
    'SUMMARY:' + icsEscape(title),
    'DESCRIPTION:' + icsEscape(memo.join('\n')),
    'BEGIN:VALARM',
    'TRIGGER:-PT10M',
    'ACTION:DISPLAY',
    'DESCRIPTION:' + icsEscape(title),
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return rows.map(foldIcsLine).join('\r\n') + '\r\n';
}

function googleCalendarUrl(lines: [string, string, string], sourceDateKey: string): string {
  const { title, memo } = priorityParts(lines);
  const nextKey = addDaysKey(sourceDateKey, 1);
  const ymd = nextKey.replace(/-/g, '');
  const params = [
    'action=TEMPLATE',
    'text=' + encodeURIComponent(title),
    'dates=' + ymd + 'T083000/' + ymd + 'T090000',
    'details=' + encodeURIComponent(memo.join('\n')),
    'ctz=' + encodeURIComponent('Asia/Seoul'),
  ];
  return 'https://calendar.google.com/calendar/render?' + params.join('&');
}

export default function ExportSheet({ open, onClose, activeDateKey, today, lines, flush }: ExportSheetProps) {
  const { t, lang } = useApp();
  const [status, setStatus] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickStatus, setPickStatus] = useState('');

  useEffect(() => {
    if (!open) {
      setPickerOpen(false);
      setPickStatus('');
      return undefined;
    }
    setStatus('');
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (pickerOpen) setPickerOpen(false);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, pickerOpen, onClose]);

  const l3 = (lines[2] || '').trim();
  const nextKey = addDaysKey(activeDateKey || today, 1);
  const nextLabel = labelOfDate(dateFromKey(nextKey), lang);
  const priority = priorityParts(lines);
  const firstLine = priority.firstLine;
  const icsLine = l3 ? `${nextLabel} 08:30–09:00 · ${priorityPreview(firstLine, priority.extraCount)}` : '';
  const icsDesc = l3 ? icsLine : '3번째 줄에 내일의 우선순위를 적으면 내일 08:30 일정으로 담아요';

  const collect = () => {
    flush();
    return collectAllEntries(lang);
  };

  return (
    <>
      <div
        className={`fs-backdrop${open ? ' open' : ''}`}
        id="exportBackdrop"
        role="dialog"
        aria-modal="true"
        aria-label="일기 내보내기"
        aria-hidden={!open}
        data-testid="export-sheet"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            setPickerOpen(false);
            onClose();
          }
        }}
      >
        <div className="fs-sheet">
          <div className="fs-head">
            <h2 className="fs-title">일기 내보내기</h2>
            <button type="button" className="fs-close prj-btn" id="exportCloseBtn" aria-label={t('close') || '닫기'} onClick={onClose}>
              {t('close') || '닫기'}
            </button>
          </div>
          <div className="fs-list">
            <button
              type="button"
              className="fs-item prj-btn"
              id="exportCopyBtn"
              data-testid="export-copy"
              onClick={() => {
                const entries = collect();
                if (!entries.length) {
                  setStatus('아직 저장된 일기가 없어요.');
                  return;
                }
                const text = buildTextExport(entries);
                if (navigator.clipboard && navigator.clipboard.writeText) {
                  navigator.clipboard
                    .writeText(text)
                    .then(() => setStatus(entries.length + '일치 일기를 복사했어요 ✓'))
                    .catch(() => setStatus('복사에 실패했어요. 파일 저장을 이용해 주세요.'));
                } else {
                  setStatus('복사에 실패했어요. 파일 저장을 이용해 주세요.');
                }
              }}
            >
              <span className="fs-item-main">
                <span className="fs-sample" style={{ fontSize: 17 }}>
                  📝 전체 텍스트 복사
                </span>
                <span className="fs-desc">저장된 모든 날짜의 세 줄을 클립보드에 복사해요</span>
              </span>
            </button>
            <button
              type="button"
              className="fs-item prj-btn"
              id="exportTxtBtn"
              data-testid="export-txt"
              onClick={() => {
                const entries = collect();
                if (!entries.length) {
                  setStatus('아직 저장된 일기가 없어요.');
                  return;
                }
                triggerDownload('three-lines-diary-' + today + '.txt', buildTextExport(entries), 'text/plain;charset=utf-8');
                setStatus(entries.length + '일치 텍스트 파일을 저장했어요 ✓');
              }}
            >
              <span className="fs-item-main">
                <span className="fs-sample" style={{ fontSize: 17 }}>
                  📄 텍스트 파일 저장 (.txt)
                </span>
                <span className="fs-desc">날짜별로 정리된 읽기 좋은 문서로 내려받아요</span>
              </span>
            </button>
            <button
              type="button"
              className="fs-item prj-btn"
              id="exportJsonBtn"
              data-testid="export-json"
              onClick={() => {
                const entries = collect();
                if (!entries.length) {
                  setStatus('아직 저장된 일기가 없어요.');
                  return;
                }
                const payload = JSON.stringify({ exportedAt: new Date().toISOString(), count: entries.length, entries }, null, 2);
                triggerDownload('three-lines-diary-backup-' + today + '.json', payload, 'application/json;charset=utf-8');
                setStatus(entries.length + '일치 JSON 백업을 저장했어요 ✓');
              }}
            >
              <span className="fs-item-main">
                <span className="fs-sample" style={{ fontSize: 17 }}>
                  💾 JSON 백업 저장 (.json)
                </span>
                <span className="fs-desc">전체 일기 데이터를 구조화된 백업 파일로 보관해요</span>
              </span>
            </button>
            <button
              type="button"
              className="fs-item prj-btn"
              id="exportIcsBtn"
              data-testid="export-ics"
              disabled={!l3}
              onClick={() => {
                if (!l3) {
                  setStatus('3번째 줄에 내일의 우선순위를 먼저 적어 주세요.');
                  return;
                }
                flush();
                setPickStatus('');
                setPickerOpen(true);
              }}
            >
              <span className="fs-item-main">
                <span className="fs-sample" style={{ fontSize: 17 }}>
                  📆 내일 캘린더에 넣기
                </span>
                <span className="fs-desc" id="exportIcsDesc">
                  {icsDesc}
                </span>
              </span>
            </button>
          </div>
          <p className="export-status" id="exportStatus" role="status" aria-live="polite">
            {status}
          </p>
        </div>
      </div>

      {/* 📆 내일 캘린더에 넣기 — .ics / Google 캘린더 선택 */}
      <div
        className={`fs-backdrop cal-backdrop${pickerOpen ? ' open' : ''}`}
        id="calPickBackdrop"
        role="dialog"
        aria-modal="true"
        aria-label="내일 캘린더에 넣기"
        aria-hidden={!pickerOpen}
        data-testid="cal-pick-sheet"
        onClick={(event) => {
          if (event.target === event.currentTarget) setPickerOpen(false);
        }}
      >
        <div className="fs-sheet cal-pick-sheet">
          <div className="fs-head">
            <h2 className="fs-title">📆 내일 캘린더에 넣기</h2>
            <button type="button" className="fs-close prj-btn" id="calPickCloseBtn" aria-label={t('close') || '닫기'} onClick={() => setPickerOpen(false)}>
              {t('close') || '닫기'}
            </button>
          </div>
          <p className="cal-pick-desc" id="calPickDesc">
            {icsLine}
          </p>
          <div className="fs-list">
            <button
              type="button"
              className="fs-item prj-btn"
              id="pickIcsBtn"
              data-testid="pick-ics"
              onClick={() => {
                if (!l3) {
                  setPickStatus('3번째 줄에 내일의 우선순위를 먼저 적어 주세요.');
                  return;
                }
                flush();
                const srcKey = activeDateKey || today;
                const nk = addDaysKey(srcKey, 1);
                triggerDownload('three-lines-diary-priority-' + nk + '.ics', buildPriorityIcs(lines, srcKey), 'text/calendar;charset=utf-8');
                setStatus(labelOfDate(dateFromKey(nk), lang) + ' 08:30 캘린더 일정 파일을 만들었어요 ✓');
                setPickerOpen(false);
              }}
            >
              <span className="fs-item-main">
                <span className="fs-sample" style={{ fontSize: 17 }}>
                  🍎 Apple / 기본 캘린더 (.ics)
                </span>
                <span className="fs-desc">iOS · macOS · 삼성 · 아웃룩 등 표준 .ics 일정 파일을 바로 만들어요</span>
              </span>
            </button>
            <button
              type="button"
              className="fs-item prj-btn"
              id="pickGoogleBtn"
              data-testid="pick-google"
              onClick={() => {
                if (!l3) {
                  setPickStatus('3번째 줄에 내일의 우선순위를 먼저 적어 주세요.');
                  return;
                }
                const srcKey = activeDateKey || today;
                const url = googleCalendarUrl(lines, srcKey);
                let win: Window | null = null;
                try {
                  win = window.open(url, '_blank');
                } catch {
                  win = null;
                }
                if (win) {
                  try {
                    win.opener = null;
                  } catch {
                    /* ignore */
                  }
                }
                setStatus('Google 캘린더 새 탭을 열었어요 ✓');
                setPickerOpen(false);
              }}
            >
              <span className="fs-item-main">
                <span className="fs-sample" style={{ fontSize: 17 }}>
                  🗓 Google 캘린더
                </span>
                <span className="fs-desc">새 탭에서 Google 캘린더 일정 등록 화면을 바로 열어요</span>
              </span>
            </button>
          </div>
          <p className="export-status" id="calPickStatus" role="status" aria-live="polite">
            {pickStatus}
          </p>
        </div>
      </div>
    </>
  );
}
