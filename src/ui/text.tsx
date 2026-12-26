import { L, type Bi } from '../i18n';
/** Shows `code` and **bold** inside plain text. Code keeps its left-to-right order in Arabic. */
export const T = ({ t }: { t: Bi | string }) => <>{L(t).split(/(`[^`]+`|\*\*[^*]+\*\*)/).map((x) => x.startsWith('`') ? <code dir="ltr">{x.slice(1, -1)}</code> : x.startsWith('**') ? <b>{x.slice(2, -2)}</b> : x)}</>;
