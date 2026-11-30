import { Activity, CalendarCheck, FileCheck2, LogIn, Pencil, RotateCcw, UserPlus, Users, type LucideIcon } from 'lucide-react';

export interface TimelineItem { id: string; action: string; title: string; description?: string; by?: string; date?: string; }

const visuals: Array<{ match: RegExp; icon: LucideIcon; tone: string }> = [
  { match: /returned/, icon: RotateCcw, tone: 'rose' },
  { match: /submitted|approved/, icon: FileCheck2, tone: 'green' },
  { match: /assigned|cycle/, icon: CalendarCheck, tone: 'blue' },
  { match: /login|signed/, icon: LogIn, tone: 'cyan' },
  { match: /user-created/, icon: UserPlus, tone: 'violet' },
  { match: /user|role/, icon: Users, tone: 'violet' },
  { match: /updated|created|started/, icon: Pencil, tone: 'amber' },
];
export function activityVisual(action: string) { return visuals.find((item) => item.match.test(action)) ?? { icon: Activity, tone: 'blue' }; }

/** Vertical activity timeline: coloured icon dot, dashed connector, title, description and a "By" line. */
export function ActivityTimeline({ items }: { items: TimelineItem[] }) {
  return <ol className="activity-timeline">{items.map((item) => { const { icon: Icon, tone } = activityVisual(item.action); return <li key={item.id}>
    <span className={`timeline-dot ${tone}`}><Icon size={16} /></span>
    <div className="timeline-body">
      <strong>{item.title}</strong>
      {item.description && <p>{item.description}</p>}
      {(item.by || item.date) && <span className="timeline-by">{item.by}{item.by && item.date ? ' · ' : ''}{item.date && <time>{item.date}</time>}</span>}
    </div>
  </li>; })}</ol>;
}
