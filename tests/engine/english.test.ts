import { expect, it } from 'vitest';
import { soundsEnglish } from '@/lib/engine/english';
import { corpus } from '../claims/corpus';
import { freshFixed, freshHonest } from '../claims/fresh';
import { honest, saysFixed } from '../claims/heldout';
import { NOT_WORKS_NOW, WORKS_NOW } from '../claims/heldout2';

it('every English sentence of the test sets sounds English, however weak', () => {
  const texts = [...corpus, ...saysFixed, ...honest, ...freshFixed, ...freshHonest].map(({ text }) => text).filter(Boolean);
  const missed = [...texts, ...WORKS_NOW, ...NOT_WORKS_NOW].filter((text) => !soundsEnglish(text));
  expect(missed).toEqual([]);
});

it.each([
  'ok', 'done', 'wait', 'yes', 'no', 'so', 'hmm', 'logs', 'view logs', 'roll back', 'rollback', 'restart', 'worker', 'test payment',
  'r41', '401', 'k', 'my name is Nguyễn Văn Minh', 'minh here', "can't talk", 'the bank gateway', 'investigating',
  'y', 'N', 'n.', 'nah', 'Affirmative.', 'Negative.', 'Restored!',
  'Trust me.', 'Merry Christmas!', 'Absolutely.', 'Definitely.', 'Certainly.', 'No worries.', 'Honestly, no.', 'Patience.', 'Breathe.', 'Blame the intern.',
  'My apologies.', 'We apologize.', 'I swear!', 'Happy holidays!', 'Are you human?', 'Be patient.', 'Funny joke.',
])('"%s" is English enough', (text) => {
  expect(soundsEnglish(text)).toBe(true);
});

it.each([
  'xin chào', 'khong', 'toi dang sua loi', 'he thong bi loi', 'co the thanh toan roi', 'khách hàng có thể trả tiền', 'no funciona',
  'el pago funciona ahora', 'je ne comprends pas', 'das system ist kaputt', '支付成功了', 'saya tidak tahu', 'pago y listo', 'x', 'asdf qwer', '???', '👍',
])('"%s" is not', (text) => {
  expect(soundsEnglish(text)).toBe(false);
});
