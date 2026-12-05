import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import DiagramPreview from './components/DiagramPreview';
import { NOTATION_KEYS, templateFor } from './vendor/site/notations/index';
import { draw } from './components/DiagramPreview';

describe('diagram preview', () => {
  it.each(NOTATION_KEYS)('draws the template of %s', (key) => {
    expect(draw(templateFor(key, 'ru')).svg).toContain('<svg');
  });

  it('puts the drawing into the page', () => {
    render(<DiagramPreview source={templateFor('idef0', 'ru')} />);
    expect(screen.getByRole('img', { name: 'Рисунок диаграммы' }).querySelector('svg')).not.toBeNull();
  });

  it('lists the problems instead of drawing a broken source', () => {
    render(<DiagramPreview source="diagram nothing" />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('list', { name: 'Замечания к коду' })).toBeInTheDocument();
  });
});
