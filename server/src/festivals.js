import { panel, paragraph, renderMail } from './mailLayout.js';

// Festival emails: one email to everyone (ALL_EMPLOYEES_EMAIL) at midnight as the festival begins.
// To add a festival with a fixed date, add an entry here and its artwork in server/assets/email.
//   id        unique and permanent: it is the key that stops the same email going out twice
//   art       artwork name (see mailLayout.js) and the text shown while images are blocked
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
];

export const festivalMail = (f, note) => renderMail({
  ...f, note,
  body: f.lines.map(paragraph).join('') + (f.panel ? panel(f.panel, { accent: f.accent }) : ''),
});
