import { BadRequestException } from '@nestjs/common';
import {
  DISPLAY_NAME_MAX_LENGTH,
  firstNameOrNull,
  normalizeDisplayName,
  resolveDisplayName,
  slackIdsNeedingNames,
} from './display-name';

describe('normalizeDisplayName', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeDisplayName('  fish   cake ')).toBe('fish cake');
    expect(normalizeDisplayName('tab\tname')).toBe('tab name');
  });

  it('turns an empty name into null (back to the Slack name)', () => {
    expect(normalizeDisplayName('')).toBeNull();
    expect(normalizeDisplayName('   ')).toBeNull();
    expect(normalizeDisplayName(null)).toBeNull();
  });

  it('caps the length', () => {
    const max = 'x'.repeat(DISPLAY_NAME_MAX_LENGTH);
    expect(normalizeDisplayName(max)).toBe(max);
    expect(() => normalizeDisplayName(max + 'x')).toThrow(BadRequestException);
  });

  it('allows accents and emoji, including joined ones', () => {
    expect(normalizeDisplayName('café 🐟')).toBe('café 🐟');
    const family = ['👨', '👩', '👧'].join(String.fromCharCode(0x200d));
    expect(normalizeDisplayName(family)).toBe(family);
  });

  it('rejects invisible and text-reordering characters', () => {
    const rlo = String.fromCharCode(0x202e);
    const zwsp = String.fromCharCode(0x200b);
    expect(() => normalizeDisplayName(`evil${rlo}name`)).toThrow(
      BadRequestException,
    );
    expect(() => normalizeDisplayName(`zero${zwsp}width`)).toThrow(
      BadRequestException,
    );
  });

  it('rejects stacked combining marks', () => {
    const acute = String.fromCharCode(0x301);
    expect(normalizeDisplayName(`e${acute}`)).toBe('é');
    // NFC folds the first accent into the z, so this leaves a stack of four
    expect(() => normalizeDisplayName(`z${acute.repeat(5)}algo`)).toThrow(
      BadRequestException,
    );
  });
});

describe('resolveDisplayName', () => {
  const slack = new Map([['U1', 'slacky']]);

  it('prefers the custom name, then Slack, then the fallback', () => {
    expect(
      resolveDisplayName({ displayName: 'mine', slackUserId: 'U1' }, slack),
    ).toBe('mine');
    expect(
      resolveDisplayName({ displayName: null, slackUserId: 'U1' }, slack),
    ).toBe('slacky');
    expect(
      resolveDisplayName({ displayName: null, slackUserId: 'U2' }, slack, 'Al'),
    ).toBe('Al');
    expect(
      resolveDisplayName({ displayName: null, slackUserId: null }, slack),
    ).toBeNull();
  });

  it('only looks up Slack for users without their own name', () => {
    expect(
      slackIdsNeedingNames([
        { displayName: 'mine', slackUserId: 'U1' },
        { displayName: null, slackUserId: 'U2' },
        { displayName: null, slackUserId: 'U2' },
        { displayName: null, slackUserId: null },
      ]),
    ).toEqual(['U2']);
  });

  it('skips the pre-onboarding placeholder first name', () => {
    expect(firstNameOrNull('Temporary')).toBeNull();
    expect(firstNameOrNull(' Al ')).toBe('Al');
  });
});
