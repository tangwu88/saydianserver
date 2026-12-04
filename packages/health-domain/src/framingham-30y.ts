import { framingham30Baseline } from './framingham-30y-baseline';

/** Framingham 2009 full CVD, BMI model, competing non-CVD mortality.
 * Baseline functions/centering constants are from the official workbook;
 * sum cause-specific increments at the supplied ordered event times.
 */
export function framingham30yPercent(input: {
  age: number; male: boolean; systolic: number; bmi: number;
  smoking: boolean; treated: boolean; diabetes: boolean;
}): number {
  if (!Number.isFinite(input.age) || input.age < 20 || input.age > 59 ||
      !Number.isFinite(input.systolic) || input.systolic <= 0 ||
      !Number.isFinite(input.bmi) || input.bmi <= 0) throw new Error('invalid_framingham_30y_input');
  const values = [Number(input.male), Math.log(input.age), Math.log(input.systolic),
    Number(input.smoking), Number(input.treated), Math.log(input.bmi), Number(input.diabetes)];
  const event = [.54089, 2.7684, 1.69824, .68916, .53163, 1.01325, .79624];
  const competing = [.47835, 3.43911, 1.57043, .98257, .18871, -.52377, .51411];
  const dot = (coefficients: number[]) => values.reduce((sum, value, i) => sum + value * coefficients[i]!, 0);
  const relativeEvent = Math.exp(dot(event) - 21.892813781348156);
  const relativeDeath = Math.exp(dot(competing) - 18.82684236277347);
  // The official workbook starts with hazard, not 1 - transformed survival.
  let total = relativeEvent * -Math.log(framingham30Baseline[0]![0]);
  for (let i = 1; i < framingham30Baseline.length; i++) {
    const [previousEvent, previousDeath] = framingham30Baseline[i - 1]!;
    const increment = Math.log(previousEvent) - Math.log(framingham30Baseline[i]![0]);
    total += previousEvent ** relativeEvent * previousDeath ** relativeDeath * relativeEvent * increment;
  }
  if (!Number.isFinite(total) || total < 0 || total > 1) throw new Error('invalid_framingham_30y_result');
  return total * 100;
}
