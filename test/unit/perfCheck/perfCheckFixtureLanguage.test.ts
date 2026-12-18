import { expect, it } from 'vitest';
import { buildFixtureLines, FIXTURE_SECONDS } from '@/components/perfCheck/perfCheckFixture';

it('renders Traditional Chinese test lyrics without changing other scripts or the timing fixture', () => {
    const lines = buildFixtureLines();
    const first = lines.find(line => line.startTime === 1);
    expect(first?.translation).toBe('我抬起頭，天空並不回望');
    expect(first?.words?.[0]?.startTime).toBe(1);
    expect(first?.words?.at(-1)?.endTime).toBe(4);
    expect(lines.find(line => line.startTime === 9)?.fullText).toBe('名前も知らない星を数える');
    expect(lines.find(line => line.startTime === 21)?.fullText).toBe('별이 대답하지 않아도 괜찮아');
    const chineseTranslations = lines.map(line => line.translation ?? '').join('');
    expect(chineseTranslations).not.toMatch(/[头并数为盏灯们没关静够]/u);
    expect(FIXTURE_SECONDS).toBe(40);
});
