// Quick rolls that suit each ruleset: the table's Dice tab and the phone companion's Dice screen.
export const MACROS = {
  dnd5e: [['d20', '1d20'], ['Advantage', '2d20kh1'], ['Disadvantage', '2d20kl1']],
  coc7: [['d100', 'd100b0'], ['Bonus die', 'd100b1'], ['Penalty die', 'd100p1']],
  tftl: [['3 dice', '3d6s6'], ['4 dice', '4d6s6'], ['5 dice', '5d6s6'], ['6 dice', '6d6s6']],
  traveller: [['2D', '2d6'], ['Boon', '3d6kh2'], ['Bane', '3d6kl2']],
  cpr: [['d10 check', '1d10cp']],
  swade: [['d6 + Wild', 'sw6'], ['d8 + Wild', 'sw8'], ['d10 + Wild', 'sw10']],
  fate: [['4dF', '4df'], ['4dF +2', '4df+2'], ['4dF +4', '4df+4']],
  yze: [['3 dice', '3d6s6'], ['4 dice', '4d6s6'], ['5 dice', '5d6s6'], ['6 dice', '6d6s6']],
  '2d20': [['2d20 ≤10', '2d20u10'], ['2d20 ≤12', '2d20u12'], ['3d20 ≤12', '3d20u12'], ['4 challenge', '4cd'], ['6 challenge', '6cd']],
  fitd: [['0d (2, low)', '2d6kl1'], ['1d', '1d6'], ['2d', '2d6kh1'], ['3d', '3d6kh1'], ['4d', '4d6kh1']],
  lasers: [['1d6', '1d6'], ['2d6', '2d6'], ['3d6', '3d6']],
  honeyheist: [['d6', '1d6']],
  risus: [['2d6', '2d6'], ['3d6', '3d6'], ['4d6', '4d6']],
};
