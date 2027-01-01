import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import ConfirmDialog from '../common/ConfirmDialog';
import { useApp } from '../../context/AppContext';
import {
  addDaysKey,
  collectAllEntries,
  dateFromKey,
  importDiaryBackup,
  labelOfDate,
  pad2,
  parseDiaryBackup,
} from '../../lib/diaryStorage';
import type { DiaryEntry, UiLang } from '../../types/diary';

/**
 * 📤 일기 내보내기 시트 (Step 3 · index.html #exportBackdrop · #calPickBackdrop 이관)
 *
 *  · 📝 전체 텍스트 복사 · 📄 .txt 저장 · 💾 JSON 백업 · 📥 JSON 백업 복원(i18n v67 — PR #158 API 연결)
 *  · 📆 내일 캘린더에 넣기 — 3번째 줄(내일의 우선순위)을 내일 08:30–09:00 KST 일정으로
 *      🍎 Apple/기본 캘린더(.ics) · 🗓 Google 캘린더 (서버 전송 0 · 전부 기기 안에서 만든다)
 *  PR #84 — 모든 문구(제목·버튼·설명·토스트·ICS 제목/메모)를 t() 로 연결 (ko/en/ja).
 *
 *  📥 JSON 백업 복원 (i18n v67) — 💾 JSON 백업 저장 바로 아래에서 로컬 `.json` 백업을 골라 복원한다.
 *   1) 파일을 고르면 `parseDiaryBackup` 으로 **선검증만** 한다(아직 저장소에 쓰지 않는다).
 *   2) 유효 항목 수(및 건너뛴 항목 수)를 공용 `ConfirmDialog` 로 안내하고, 사용자가 확인해야만
 *      `importDiaryBackup` 을 실행한다(실수 덮어쓰기 방지).
 *   3) 잘못된 JSON · 빈 백업 · 읽기 실패는 예외 없이 에러 토스트로 안내한다.
 *   4) 복원이 끝나면 결과 건수 토스트를 띄우고 `reload()` 로 현재 뷰·통계·검색 인덱스를 즉시 갱신한다.
 */
export interface ExportSheetProps {
  open: boolean;
  onClose: () => void;
  activeDateKey: string;
  today: string;
  lines: [string, string, string];
  flush: () => void;
  /** 복원 완료 후 현재 뷰·통계를 즉시 다시 읽는다 (useDiaryStore.reload) */
  reload: () => void;
}

type Translate = (key: string, vars?: Record<string, unknown>) => string;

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
 *  PR #84 — 기본 제목·메모 라벨도 t() 로 다국어화.
 */
function priorityParts(lines: [string, string, string], t: Translate) {
  const l1 = (lines[0] || '').trim();
  const l2 = (lines[1] || '').trim();
  const l3 = (lines[2] || '').trim();
  const rawLines = l3 ? l3.split(/\r?\n/) : [];
  const firstIdx = rawLines.findIndex((ln) => ln.trim().length > 0);
  const firstLine = firstIdx >= 0 ? rawLines[firstIdx].trim() : '';
  const title = firstLine || t('exportIcsDefaultTitle');
  const extraCount = firstIdx >= 0 ? rawLines.slice(firstIdx + 1).filter((ln) => ln.trim().length > 0).length : 0;
  const hasMore = extraCount > 0;
  const memo: string[] = [];
  if (l1) memo.push(t('exportIcsMemoMind', { text: l1 }));
  if (l2) memo.push(t('exportIcsMemoThanks', { text: l2 }));
  if (hasMore) memo.push(t('exportIcsMemoPriority', { text: l3 }));
  return { title, memo, l3, firstLine, extraCount, hasMore };
}

function priorityPreview(firstLine: string, extraCount: number, t: Translate): string {
  // 1줄이면 기존과 동일 — 2행 이상(빈 줄 제외)일 때만 `외 N줄` 을 붙인다.
  return extraCount > 0 ? t('exportIcsPreviewMore', { first: firstLine, n: extraCount }) : t('exportIcsPreview', { first: firstLine });
}

function buildPriorityIcs(lines: [string, string, string], sourceDateKey: string, lang: UiLang, t: Translate): string {
  const { title, memo } = priorityParts(lines, t);
  const nextKey = addDaysKey(sourceDateKey, 1);
  const ymd = nextKey.replace(/-/g, '');
  const now = new Date();
  const uid = 'tld-' + nextKey + '-' + now.getTime().toString(36) + '@three-lines-diary';
  const prodLang = lang === 'ja' ? 'JA' : lang === 'en' ? 'EN' : 'KO';
  const rows = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ThreeLinesDiary//Priority//' + prodLang,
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

function googleCalendarUrl(lines: [string, string, string], sourceDateKey: string, t: Translate): string {
  const { title, memo } = priorityParts(lines, t);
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

export default function ExportSheet({ open, onClose, activeDateKey, today, lines, flush, reload }: ExportSheetProps) {
  const { t, lang, showToast } = useApp();
  const [status, setStatus] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickStatus, setPickStatus] = useState('');
  /** 📥 백업 복원 확인 대기 — 파일에서 읽은 원문과 선검증 결과(유효·건너뜀) */
  const [pendingImport, setPendingImport] = useState<{ text: string; valid: number; skipped: number } | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setPickerOpen(false);
      setPickStatus('');
      setPendingImport(null);
      setImportBusy(false);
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
  const priority = priorityParts(lines, t);
  const firstLine = priority.firstLine;
  const icsLine = l3 ? `${nextLabel} 08:30–09:00 · ${priorityPreview(firstLine, priority.extraCount, t)}` : '';
  const icsDesc = l3 ? icsLine : t('exportIcsDescEmpty');

  const collect = () => {
    flush();
    return collectAllEntries(lang);
  };

  /* ── 📥 JSON 백업 복원 — 파일 선택 → 선검증 → ConfirmDialog 확인 → importDiaryBackup ── */
  const onImportFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files && input.files[0] ? input.files[0] : null;
    /* 같은 파일을 다시 골라도 change 가 다시 오도록 초기화 */
    input.value = '';
    if (!file) return;
    file
      .text()
      .then((text) => {
        const parsed = parseDiaryBackup(text);
        if (!parsed.entries.length) {
          setPendingImport(null);
          /* parseDiaryBackup 은 JSON 파싱 실패도 예외 없이 total 0 · invalid 1 로 돌려준다 */
          const parseFailed = parsed.total === 0 && parsed.invalid > 0;
          showToast(parseFailed ? t('importInvalidToast') : t('importEmptyToast'), { type: 'error', duration: 4200 });
          return;
        }
        setImportBusy(false);
        setPendingImport({ text, valid: parsed.entries.length, skipped: parsed.invalid });
      })
      .catch(() => {
        setPendingImport(null);
        showToast(t('importReadFailToast'), { type: 'error', duration: 4200 });
      });
  };

  const confirmImport = () => {
    const pending = pendingImport;
    if (!pending || importBusy) return;
    setImportBusy(true);
    try {
      /* 디바운스 대기 중인 입력을 먼저 내려보낸 뒤 복원 — 복원 후 늦게 도착한 입력이 백업 내용을 덮지 않게 */
      flush();
      const result = importDiaryBackup(pending.text);
      reload();
      setPendingImport(null);
      if (result.imported > 0) {
        const doneText = t('importDoneToast', { n: result.imported });
        setStatus(doneText);
        showToast(doneText, { type: 'success' });
      } else {
        const emptyText = t('importEmptyToast');
        setStatus(emptyText);
        showToast(emptyText, { type: 'error', duration: 4200 });
      }
    } catch {
      setPendingImport(null);
      showToast(t('importFailToast'), { type: 'error', duration: 4200 });
    } finally {
      setImportBusy(false);
    }
  };

  const importMessage = pendingImport
    ? t('importConfirmMessage', { n: pendingImport.valid }) +
      (pendingImport.skipped > 0 ? ' ' + t('importConfirmSkipped', { skipped: pendingImport.skipped }) : '')
    : '';

  return (
    <>
      <div
        className={`fs-backdrop${open ? ' open' : ''}`}
        id="exportBackdrop"
        role="dialog"
        aria-modal="true"
        aria-label={t('exportTitle')}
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
            <h2 className="fs-title">{t('exportTitle')}</h2>
            <button type="button" className="fs-close prj-btn" id="exportCloseBtn" aria-label={t('close')} onClick={onClose}>
              {t('close')}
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
                  setStatus(t('exportEmpty'));
                  return;
                }
                const text = buildTextExport(entries);
                if (navigator.clipboard && navigator.clipboard.writeText) {
                  navigator.clipboard
                    .writeText(text)
                    .then(() => setStatus(t('exportCopyDone', { n: entries.length })))
                    .catch(() => setStatus(t('exportCopyFail')));
                } else {
                  setStatus(t('exportCopyFail'));
                }
              }}
            >
              <span className="fs-item-main">
                <span className="fs-sample" style={{ fontSize: 17 }}>
                  {t('exportCopyAll')}
                </span>
                <span className="fs-desc">{t('exportCopyAllDesc')}</span>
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
                  setStatus(t('exportEmpty'));
                  return;
                }
                triggerDownload('three-lines-diary-' + today + '.txt', buildTextExport(entries), 'text/plain;charset=utf-8');
                setStatus(t('exportTxtDone', { n: entries.length }));
              }}
            >
              <span className="fs-item-main">
                <span className="fs-sample" style={{ fontSize: 17 }}>
                  {t('exportTxt')}
                </span>
                <span className="fs-desc">{t('exportTxtDesc')}</span>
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
                  setStatus(t('exportEmpty'));
                  return;
                }
                const payload = JSON.stringify({ exportedAt: new Date().toISOString(), count: entries.length, entries }, null, 2);
                triggerDownload('three-lines-diary-backup-' + today + '.json', payload, 'application/json;charset=utf-8');
                setStatus(t('exportJsonDone', { n: entries.length }));
              }}
            >
              <span className="fs-item-main">
                <span className="fs-sample" style={{ fontSize: 17 }}>
                  {t('exportJson')}
                </span>
                <span className="fs-desc">{t('exportJsonDesc')}</span>
              </span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              id="importJsonFile"
              data-testid="import-json-input"
              aria-hidden="true"
              tabIndex={-1}
              onChange={onImportFileChange}
            />
            <button
              type="button"
              className="fs-item prj-btn"
              id="importJsonBtn"
              data-testid="import-json"
              onClick={() => importInputRef.current?.click()}
            >
              <span className="fs-item-main">
                <span className="fs-sample" style={{ fontSize: 17 }}>
                  {t('importJson')}
                </span>
                <span className="fs-desc">{t('importJsonDesc')}</span>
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
                  setStatus(t('exportNeedPriority'));
                  return;
                }
                flush();
                setPickStatus('');
                setPickerOpen(true);
              }}
            >
              <span className="fs-item-main">
                <span className="fs-sample" style={{ fontSize: 17 }}>
                  {t('exportIcs')}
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
        aria-label={t('exportIcs')}
        aria-hidden={!pickerOpen}
        data-testid="cal-pick-sheet"
        onClick={(event) => {
          if (event.target === event.currentTarget) setPickerOpen(false);
        }}
      >
        <div className="fs-sheet cal-pick-sheet">
          <div className="fs-head">
            <h2 className="fs-title">{t('exportIcs')}</h2>
            <button type="button" className="fs-close prj-btn" id="calPickCloseBtn" aria-label={t('close')} onClick={() => setPickerOpen(false)}>
              {t('close')}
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
                  setPickStatus(t('exportNeedPriority'));
                  return;
                }
                flush();
                const srcKey = activeDateKey || today;
                const nk = addDaysKey(srcKey, 1);
                triggerDownload('three-lines-diary-priority-' + nk + '.ics', buildPriorityIcs(lines, srcKey, lang, t), 'text/calendar;charset=utf-8');
                setStatus(t('exportIcsDone', { date: labelOfDate(dateFromKey(nk), lang) }));
                setPickerOpen(false);
              }}
            >
              <span className="fs-item-main">
                <span className="fs-sample" style={{ fontSize: 17 }}>
                  {t('exportPickIcs')}
                </span>
                <span className="fs-desc">{t('exportPickIcsDesc')}</span>
              </span>
            </button>
            <button
              type="button"
              className="fs-item prj-btn"
              id="pickGoogleBtn"
              data-testid="pick-google"
              onClick={() => {
                if (!l3) {
                  setPickStatus(t('exportNeedPriority'));
                  return;
                }
                const srcKey = activeDateKey || today;
                const url = googleCalendarUrl(lines, srcKey, t);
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
                setStatus(t('exportGoogleOpened'));
                setPickerOpen(false);
              }}
            >
              <span className="fs-item-main">
                <span className="fs-sample" style={{ fontSize: 17 }}>
                  {t('exportPickGoogle')}
                </span>
                <span className="fs-desc">{t('exportPickGoogleDesc')}</span>
              </span>
            </button>
          </div>
          <p className="export-status" id="calPickStatus" role="status" aria-live="polite">
            {pickStatus}
          </p>
        </div>
      </div>

      {/* 📥 JSON 백업 복원 확인 — 유효 항목 수를 보여 주고 확인해야만 importDiaryBackup 실행 */}
      <ConfirmDialog
        open={!!pendingImport}
        title={t('importConfirmTitle')}
        message={importMessage}
        confirmLabel={t('importConfirmOk') || '복원하기'}
        cancelLabel={t('confirmCancel') || '취소'}
        busy={importBusy}
        lang={lang}
        onConfirm={confirmImport}
        onCancel={() => {
          if (!importBusy) setPendingImport(null);
        }}
      />
    </>
  );
}
