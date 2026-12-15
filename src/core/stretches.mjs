// Optional stretches after a workout (OUR DESIGN, Elia 15.12: "whoever chooses it"). Off until you switch it on in Settings.
// Two simple, safe stretches for each of the ten main muscle groups, written by us (no copied texts, no photos). Not medical advice.
// `sec` is the total hold time; `each` means the time is split between two sides (half per side).
import { MAIN_GROUPS } from './bonus.mjs';

const S = (id, sec, each, en, he, stepEn, stepHe) => ({ id, sec, each, nameEn: en, nameHe: he, stepEn, stepHe });

export const STRETCHES = Object.freeze({
  chest: [
    S('chest-door', 60, true, 'Doorway chest stretch', 'מתיחת חזה בפתח דלת', 'Stand in a doorway with a forearm on the frame, elbow at shoulder height. Turn gently away until the chest stretches. Switch sides.', 'עומדים בפתח דלת, האמה על המשקוף והמרפק בגובה הכתף. מסתובבים לאט לצד השני עד שמרגישים מתיחה בחזה. מחליפים צד.'),
    S('chest-clasp', 30, false, 'Hands behind the back', 'ידיים מאחורי הגב', 'Clasp your hands behind your back, straighten the arms and lift them a little. Keep the chest open and breathe slowly.', 'משלבים את הידיים מאחורי הגב, מיישרים את הזרועות ומרימים מעט. החזה פתוח ונושמים לאט.'),
  ],
  back: [
    S('back-child', 40, false, "Child's pose", 'תנוחת הילד', 'Kneel, sit back on your heels and reach your arms forward along the floor. Let the back relax and breathe slowly.', 'כורעים, מתיישבים על העקבים ומותחים את הידיים קדימה על הרצפה. הגב נרגע ונושמים לאט.'),
    S('back-hug', 30, false, 'Self-hug', 'חיבוק עצמי', 'Cross your arms in front of you in a hug, round the upper back and look down. Hold and breathe.', 'מצלבים את הזרועות לפנים בחיבוק, מעגלים את הגב העליון ומביטים למטה. מחזיקים ונושמים.'),
  ],
  shoulders: [
    S('sh-cross', 60, true, 'Cross-body shoulder stretch', 'מתיחת כתף מול החזה', 'Bring one arm straight across the chest and pull it closer with the other hand. Switch sides.', 'מביאים זרוע ישרה מול החזה ומקרבים אותה עם היד השנייה. מחליפים צד.'),
    S('sh-neck', 60, true, 'Neck side stretch', 'מתיחת צוואר לצד', 'Sit or stand tall, tilt one ear toward the shoulder and let the head hang. Keep the shoulders down. Switch sides.', 'יושבים או עומדים זקוף, מטים אוזן אחת לכתף וראש נרגע. הכתפיים נשארות למטה. מחליפים צד.'),
  ],
  biceps: [
    S('bi-wall', 60, true, 'Wall biceps stretch', 'מתיחת דו-ראשי בקיר', 'Put a palm on a wall at shoulder height, fingers pointing back, and turn the body slowly away. Switch sides.', 'מניחים כף יד על קיר בגובה הכתף, האצבעות לאחור, ומסתובבים לאט לצד השני. מחליפים צד.'),
    S('bi-forearm', 60, true, 'Forearm stretch', 'מתיחת אמות', 'Reach one arm forward, palm up, and pull the fingers down gently with the other hand. Switch sides.', 'מושיטים זרוע קדימה עם כף היד למעלה ומושכים את האצבעות למטה בעדינות עם היד השנייה. מחליפים צד.'),
  ],
  triceps: [
    S('tri-over', 60, true, 'Overhead triceps stretch', 'מתיחת תלת-ראשי מעל הראש', 'Raise one arm, bend the elbow behind the head and press on the elbow with the other hand. Switch sides.', 'מרימים זרוע, מכופפים את המרפק מאחורי הראש ולוחצים עליו בעדינות עם היד השנייה. מחליפים צד.'),
    S('tri-wrist', 60, true, 'Wrist stretch', 'מתיחת פרקי ידיים', 'Reach one arm forward, palm down, and pull the fingers toward you gently. Switch sides.', 'מושיטים זרוע קדימה עם כף היד למטה ומושכים את האצבעות אליכם בעדינות. מחליפים צד.'),
  ],
  quads: [
    S('quad-stand', 60, true, 'Standing quad stretch', 'מתיחת ארבע-ראשי בעמידה', 'Hold a wall, bring one heel toward the glute and hold the ankle. Knees together, hips forward. Switch sides.', 'נשענים על קיר, מקרבים עקב לעכוז ואוחזים בקרסול. הברכיים צמודות והאגן קדימה. מחליפים צד.'),
    S('quad-hip', 60, true, 'Kneeling hip stretch', 'מתיחת מקפלי ירך בכריעה', 'Kneel on one knee, push the hips gently forward and keep the chest tall. Switch sides.', 'כורעים על ברך אחת, דוחפים את האגן קדימה בעדינות והחזה זקוף. מחליפים צד.'),
  ],
  hamstrings: [
    S('ham-seat', 40, false, 'Seated forward fold', 'הטיה קדימה בישיבה', 'Sit with legs straight, hinge forward from the hips and reach toward the feet. Stop where you feel a stretch, not pain.', 'יושבים עם רגליים ישרות, מתקפלים קדימה מהמותניים ומושיטים ידיים לכיוון כפות הרגליים. עוצרים כשמרגישים מתיחה, לא כאב.'),
    S('ham-lie', 60, true, 'Lying hamstring stretch', 'מתיחת שרירי הירך האחוריים בשכיבה', 'Lie on your back, lift one leg and hold behind the thigh. Straighten the knee a little. Switch sides.', 'שוכבים על הגב, מרימים רגל ואוחזים מאחורי הירך. מיישרים מעט את הברך. מחליפים צד.'),
  ],
  glutes: [
    S('glute-4', 60, true, 'Figure-4 stretch', 'מתיחת ארבע בשכיבה', 'Lie on your back, cross one ankle over the opposite knee and pull that thigh toward you. Switch sides.', 'שוכבים על הגב, מניחים קרסול על הברך הנגדית ומקרבים את הירך אליכם. מחליפים צד.'),
    S('glute-seat', 60, true, 'Seated glute stretch', 'מתיחת עכוז בישיבה', 'Sit tall, rest one ankle on the other knee and lean forward with a flat back. Switch sides.', 'יושבים זקוף, מניחים קרסול על הברך השנייה ונשענים קדימה עם גב ישר. מחליפים צד.'),
  ],
  calves: [
    S('calf-wall', 60, true, 'Wall calf stretch', 'מתיחת תאומים בקיר', 'Hands on a wall, one leg back with the heel down, front knee bent. Switch sides.', 'ידיים על קיר, רגל אחת אחורה עם העקב על הרצפה והברך הקדמית כפופה. מחליפים צד.'),
    S('calf-down', 30, false, 'Downward dog', 'כלב מביט מטה', 'Hips high, hands and feet on the floor. Press the heels toward the floor and pedal the feet slowly.', 'האגן גבוה, ידיים ורגליים על הרצפה. לוחצים את העקבים לכיוון הרצפה ומזיזים את הרגליים לסירוגין לאט.'),
  ],
  abs: [
    S('abs-cobra', 30, false, 'Cobra', 'קוברה', 'Lie face down, press up on your hands and lift the chest. Keep the hips on the floor and the shoulders away from the ears.', 'שוכבים על הבטן, לוחצים על הידיים ומרימים את החזה. האגן נשאר על הרצפה והכתפיים רחוקות מהאוזניים.'),
    S('abs-side', 60, true, 'Standing side bend', 'הטיה לצד בעמידה', 'Reach one arm overhead and lean gently to the other side. Breathe into the stretched side. Switch sides.', 'מושיטים זרוע אחת מעל הראש ונשענים בעדינות לצד השני. נושמים אל הצד המתוח. מחליפים צד.'),
  ],
});

/** The groups worked in a workout (done, non-warm-up sets), most sets first. */
export function groupsWorked(workout, byId) {
  const n = new Map();
  for (const e of workout?.entries ?? []) {
    const g = byId[e.exerciseId]?.muscleGroup;
    if (!MAIN_GROUPS.includes(g)) continue;
    const sets = (e.sets ?? []).filter((s) => s.done && s.type !== 'warmup').length;
    if (sets) n.set(g, (n.get(g) ?? 0) + sets);
  }
  return [...n].sort((a, b) => b[1] - a[1] || MAIN_GROUPS.indexOf(a[0]) - MAIN_GROUPS.indexOf(b[0])).map(([g]) => g);
}

/** The stretches for a workout: up to `groups` groups x `perGroup` stretches. -> [{ ...stretch, group }] */
export function stretchPlan(workout, byId, { groups = 3, perGroup = 2 } = {}) {
  return groupsWorked(workout, byId).slice(0, groups).flatMap((g) => (STRETCHES[g] ?? []).slice(0, perGroup).map((s) => ({ ...s, group: g })));
}

export const planSeconds = (plan) => plan.reduce((n, s) => n + s.sec, 0);
