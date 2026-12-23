import { describe, expect, it } from 'vitest';
import { generateDoctorReportPdf, pdfSafe } from './pdfReport';
import { DEFAULT_SETTINGS } from '../db/database';
import { generateSyntheticDemoData } from '../analysis/correlations';
import { addDays, toLocalDateKey } from '../utils/dates';

describe('report PDF', () => {
  it('toglie i simboli che rovinano le righe, tiene gli accenti', () => {
    expect(pdfSafe('Calo ≥3 punti 🙂 è già')).toBe('Calo almeno 3 punti  è già');
  });

  it('resta entro 3 pagine anche con 6 mesi e note lunghissime', async () => {
    const demo = generateSyntheticDemoData(addDays(toLocalDateKey(new Date()), -89));
    const blob = await generateDoctorReportPdf({
      months: 6,
      ...demo,
      medications: [],
      intakes: [],
      settings: DEFAULT_SETTINGS,
      doctorQuestions: 'Domanda per il medico. '.repeat(400),
    });
    const text = new TextDecoder('latin1').decode(await blob.arrayBuffer());
    expect(text.startsWith('%PDF')).toBe(true);
    expect(text.match(/\/Type \/Page\b/g)?.length).toBe(3);
  });
});
