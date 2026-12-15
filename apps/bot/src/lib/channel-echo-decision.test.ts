import { describe, expect, test } from 'bun:test';
import type { Message } from '@/harness/types';
import { shouldEcho } from './channel-echo-decision';

function message(overrides: Partial<Message> = {}): Message {
  return {
    attachments: [],
    author: { isBot: false, isMe: false, userId: 'U0AAA', userName: 'someone' },
    id: '1797371575.194659',
    isMention: false,
    metadata: {},
    raw: { text: 'hello there' },
    text: 'hello there',
    threadId: 'slack:C0CLA8GJ2VA:1797371575.194659',
    ...overrides,
  };
}

describe('shouldEcho', () => {
  test('an ordinary message gets the fixed reply', () => {
    expect(
      shouldEcho({
        codeChannel: false,
        message: message(),
        reply: ':threadparrot:',
      })
    ).toBe(true);
  });

  test('nothing happens with parrot mode off, or an empty reply', () => {
    for (const reply of [undefined, '', '   ']) {
      expect(
        shouldEcho({ codeChannel: false, message: message(), reply })
      ).toBe(false);
    }
  });

  test('a mention is a question, so a mention gets a real turn', () => {
    expect(
      shouldEcho({
        codeChannel: false,
        message: message({ isMention: true }),
        reply: ':threadparrot:',
      })
    ).toBe(false);
  });

  test('bots and kyto itself are never echoed back at', () => {
    for (const author of [
      { isBot: true, isMe: false, userId: 'U0BBB', userName: 'other bot' },
      { isBot: true, isMe: true, userId: 'U0BD3555UCQ', userName: 'kyto' },
      { isBot: false, isMe: false, userId: 'USLACKBOT', userName: 'slackbot' },
    ]) {
      expect(
        shouldEcho({
          codeChannel: false,
          message: message({ author }),
          reply: ':threadparrot:',
        })
      ).toBe(false);
    }
  });

  test('messages kyto stays silent about stay silent', () => {
    for (const text of [
      '## not for you',
      ';; aside',
      'aside ## still an aside',
      '<> only the agents i named',
      '&lt;&gt; only the agents i named',
      '<!here> standup in five',
      '<!channel> lunch',
      '<!subteam^S0123> anyone about',
    ]) {
      expect(
        shouldEcho({
          codeChannel: false,
          message: message({ raw: { text }, text }),
          reply: ':threadparrot:',
        })
      ).toBe(false);
    }
  });

  test('a code channel keeps answering every message for real', () => {
    expect(
      shouldEcho({
        codeChannel: true,
        message: message(),
        reply: ':threadparrot:',
      })
    ).toBe(false);
  });
});
