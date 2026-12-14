import { panel, paragraph, renderMail } from './mailLayout.js';

// Festival emails: one email to everyone (ALL_EMPLOYEES_EMAIL) at midnight as the festival begins.
// To add a festival with a fixed date, add an entry here and its artwork in server/assets/email.
//   id        unique and permanent: it is the key that stops the same email going out twice
//   year      optional: send it in that year only, for artwork or wording that names the year
//   art       artwork name (see mailLayout.js) and the text shown while images are blocked
//   fullWidth optional: run the text the full width of the window
//   lines     paragraphs (HTML allowed)
//   panel     optional list under the text: a title and [icon, label, value] rows
//   accent    colour of the values in the panel
export const festivals = [
  {
    id: 'christmas',
    name: 'Christmas',
    month: 12,
    day: 25,
    subject: "🎄 Merry Christmas! Sit back, you've earned it",
    preview: 'A little Christmas cheer from all of us at S Cube Ergonomics.',
    art: { name: 'christmas', alt: 'Merry Christmas' },
    accent: '#b4432f',
    heading: "Sit back. You've earned it.",
    lines: [
      'All year, you help people sit better, work better and feel better. Today, we hope you get to do the same.',
      'Thank you for the care, the ideas and the good humour you bring to S&nbsp;Cube Ergonomics. Wishing you and your family a warm and very merry Christmas.',
    ],
    panel: {
      title: 'Recommended settings for today',
      rows: [
        ['🪑', 'Backrest', 'Fully reclined'],
        ['🧦', 'Feet', 'Up'],
        ['🍰', 'Plum\u00a0cake', 'Second slice approved'],
        ['🎁', 'Worries', 'Out of reach'],
      ],
    },
    signOff: ['With warm wishes,', 'Team S Cube Ergonomics'],
  },
  {
    id: 'new-year-2027',
    name: 'New Year 2027',
    month: 1,
    day: 1,
    year: 2027,
    subject: '🎆 Happy New Year 2027 from S Cube Ergonomics',
    preview: 'Warm wishes to you and your family for the year ahead.',
    art: { name: 'new-year-2027', alt: 'Happy New Year 2027' },
    fullWidth: true,
    heading: 'Wishing you a Happy New Year 2027',
    lines: [
      'Dear Team,',
      'On behalf of S&nbsp;Cube Ergonomics, we extend our warmest wishes to you and your family for a happy and prosperous New Year.',
      'We sincerely thank you for your dedication, hard work and valuable contribution throughout 2026. Our achievements have been possible because of your commitment.',
      'May 2027 bring you good health, happiness and success. We look forward to reaching new milestones together.',
    ],
    signOff: ['With warm regards,', 'Team S Cube Ergonomics'],
  },
];

export const festivalMail = (f, note) => renderMail({
  ...f, note,
  body: f.lines.map(paragraph).join('') + (f.panel ? panel(f.panel, { accent: f.accent }) : ''),
});
