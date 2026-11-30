import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Send, Sparkles, Trash2 } from 'lucide-react';
import { answerQuestion, askQuestionIds, matchQuestion, type AskAnswer, type AskColumn, type AskQuestionId, type AskScope } from '../services/ask-data.service';
import '../i18n';

interface Message { id: number; question: string; questionId: AskQuestionId | null; pending: boolean }

const THINKING_MS = 650;

export function AskDataPanel({ scope }: { scope: AskScope }) {
  const { t } = useTranslation('admin');
  const inputId = useId();
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const timers = useRef<number[]>([]);
  const nextId = useRef(1);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), []);
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' }); }, [messages]);

  // Answers are recomputed from live scope on render so filters and language changes always apply.
  const answers = useMemo(() => {
    const result = new Map<AskQuestionId, AskAnswer>();
    for (const message of messages) if (message.questionId && !message.pending && !result.has(message.questionId)) result.set(message.questionId, answerQuestion(message.questionId, scope));
    return result;
  }, [messages, scope]);

  const ask = (question: string, presetId?: AskQuestionId) => {
    const text = question.trim();
    if (!text) return;
    const id = nextId.current++;
    const questionId = presetId ?? matchQuestion(text);
    setMessages((current) => [...current, { id, question: text, questionId, pending: true }]);
    setDraft('');
    timers.current.push(window.setTimeout(() => setMessages((current) => current.map((message) => (message.id === id ? { ...message, pending: false } : message))), THINKING_MS));
  };
  const submit = (event: FormEvent) => { event.preventDefault(); ask(draft); };

  return <section className="admin-card ask-data-card" aria-labelledby={`${inputId}-title`}>
    <div className="admin-card-heading"><div><h2 id={`${inputId}-title`}><Sparkles size={16} aria-hidden="true" /> {t('ask.title')}</h2><p>{t('ask.subtitle')}</p></div><span className="admin-sample-chip">{t('ask.simulatedBadge')}</span></div>
    <div className="ask-data-body">
      <div className="ask-data-presets" role="group" aria-label={t('ask.suggested')}>
        <span>{t('ask.suggested')}</span>
        {askQuestionIds.map((id) => <button type="button" key={id} className="ask-data-chip" onClick={() => ask(t(`ask.questions.${id}`), id)}>{t(`ask.questions.${id}`)}</button>)}
      </div>
      <div className="ask-data-log" ref={logRef} role="log" aria-live="polite" aria-label={t('ask.conversation')}>
        {messages.length === 0 && <p className="ask-data-empty">{t('ask.empty')}</p>}
        {messages.map((message) => {
          const answer = message.questionId ? answers.get(message.questionId) : undefined;
          return <div className="ask-data-turn" key={message.id}>
            <div className="ask-data-bubble ask-data-user">{message.question}</div>
            <div className="ask-data-bubble ask-data-assistant">
              {message.pending ? <span className="ask-data-thinking">{t('ask.thinking')}</span>
                : !message.questionId ? <><p>{t('ask.unsupported')}</p><ul>{askQuestionIds.map((id) => <li key={id}>{t(`ask.questions.${id}`)}</li>)}</ul></>
                : answer && <AnswerView answer={answer} />}
            </div>
          </div>;
        })}
      </div>
      <form className="ask-data-form" onSubmit={submit}>
        <label className="sr-only" htmlFor={inputId}>{t('ask.inputLabel')}</label>
        <input id={inputId} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={t('ask.placeholder')} autoComplete="off" maxLength={200} />
        <button type="submit" className="admin-primary-button" disabled={!draft.trim()}><Send size={14} aria-hidden="true" />{t('ask.send')}</button>
        <button type="button" className="admin-secondary-button" onClick={() => setMessages([])} disabled={messages.length === 0}><Trash2 size={14} aria-hidden="true" />{t('ask.clear')}</button>
      </form>
      <p className="ask-data-note">{t('ask.disclosure')}</p>
    </div>
  </section>;
}

function AnswerView({ answer }: { answer: AskAnswer }) {
  const { t } = useTranslation('admin');
  const count = answer.rows.length;
  const format = (column: AskColumn, value: string | number) => {
    if (column.type === 'percent') return `${Number(value) > 0 ? '+' : ''}${Number(value).toFixed(1)}%`;
    if (column.type === 'points') return `${Number(value) > 0 ? '+' : ''}${Number(value).toFixed(1)} ${t('ask.pp')}`;
    if (column.type === 'status') return t(`ask.status.${value}`);
    return value;
  };
  return <>
    <p className="ask-data-summary">{count === 0 ? t(`ask.none.${answer.questionId}`) : t(`ask.summary.${answer.questionId}`, { count })}</p>
    {count > 0 && <div className="admin-table-scroll"><table className="admin-table">
      <thead><tr>{answer.columns.map((column) => <th key={column.key} scope="col">{t(`ask.columns.${column.key}`)}</th>)}</tr></thead>
      <tbody>{answer.rows.map((row, index) => <tr key={`${row.facilityId ?? row.country}-${index}`}>{answer.columns.map((column) => <td key={column.key} className={column.type === 'percent' || column.type === 'points' ? (Number(row[column.key]) < 0 ? 'ask-neg' : 'ask-pos') : undefined}>{format(column, row[column.key])}</td>)}</tr>)}</tbody>
    </table></div>}
    <p className="ask-data-method">{t(`ask.method.${answer.questionId}`)}</p>
  </>;
}
