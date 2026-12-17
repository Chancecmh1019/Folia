import { expect, it } from 'vitest';
import { compareLocaleCoverage } from '../../../dev/i18n/localeCoverage.mjs';

it('cannot hide incomplete catalog keys behind English fallback', () => {
    const reference = { account: { connect: 'Connect', hello: 'Hello {{name}}', empty: 'Not empty', time: '{{n}} / {{total}}' }, list: ['One'] };
    const translated = { account: { hello: '您好', empty: ' ', time: '{{total}} 分之 {{n}}', obsolete: '舊的' }, list: ['一'] };
    expect(compareLocaleCoverage(reference, translated)).toMatchObject({
        total: 5, translated: 2, complete: false,
        missing: ['account.connect'], blank: ['account.empty'], placeholders: ['account.hello'],
        extra: ['account.obsolete'], remainingBySection: [['account', 3]],
    });
});

it('permits placeholders to change order but not to be duplicated or silently renamed', () => {
    const reference = { label: '{{count}} by {{author}}' };
    expect(compareLocaleCoverage(reference, { label: '{{author}} の {{count}}' }).complete).toBe(true);
    expect(compareLocaleCoverage(reference, { label: '{{count}} {{name}} {{name}}' }).complete).toBe(false);
});
