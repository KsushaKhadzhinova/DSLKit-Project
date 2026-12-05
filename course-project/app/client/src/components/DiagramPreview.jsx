import { useEffect, useMemo, useRef } from 'react';
import { renderLocal } from '../vendor/site/engines/local-engine';
import { formatProblem, parseDiagram } from '../vendor/site/notations/index';
import { sanitizeSvg } from '../vendor/site/utils/dataParser';

// Draws the DSL text in the browser with the parser and the engine of the main editor; nothing is sent to a server.
export const draw = (source) => {
  const model = parseDiagram(source);
  const problems = model.problems.map((item) => ({ line: item.line, severity: item.severity, text: formatProblem(item, 'ru') }));
  const broken = model.empty || problems.some((item) => item.severity === 'error');
  return { problems, svg: broken ? null : renderLocal(model) };
};

export default function DiagramPreview({ source }) {
  const host = useRef(null);
  const { svg, problems } = useMemo(() => draw(source), [source]);

  useEffect(() => {
    if (!host.current) return;
    // The drawing enters the page as DOM nodes after cleaning, never as a string of markup.
    const node = svg && sanitizeSvg(svg, new DOMParser());
    host.current.replaceChildren(...(node ? [document.importNode(node, true)] : []));
  }, [svg]);

  return (
    <section className="preview" aria-labelledby="preview-title">
      <h2 id="preview-title">Диаграмма</h2>
      {svg ? (
        <div className="preview__canvas" ref={host} role="img" aria-label="Рисунок диаграммы" />
      ) : (
        <p className="note">
          <span className="note__text">Рисунок появится, когда в коде не будет ошибок. Первая строка задает нотацию, например: diagram idef0 &quot;Заказ&quot;</span>
        </p>
      )}
      {problems.length > 0 && (
        <ul className="preview__problems" aria-label="Замечания к коду">
          {problems.map((item, index) => (
            <li key={index} className={`preview__problem preview__problem--${item.severity}`}>
              {item.line ? `Строка ${item.line}: ` : ''}
              {item.text}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
