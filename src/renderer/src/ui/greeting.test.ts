import { describe, expect, it } from 'vitest';
import { Greeting } from './greeting';

describe('Greeting', () => {
  it('fires once, when the greeting line shows up', () => {
    const g = new Greeting();
    g.start(true);
    expect(g.take()).toBe(false);
    g.shown();
    expect(g.take()).toBe(true);
    expect(g.take()).toBe(false);
  });

  it('other lines are no greeting', () => {
    const g = new Greeting();
    g.start(false);
    g.shown();
    expect(g.take()).toBe(false);
  });

  it('a line the user talked over never fires', () => {
    const g = new Greeting();
    g.start(true);
    g.drop();
    g.shown();
    expect(g.take()).toBe(false);
  });

  it('a new line replaces a greeting that was not shown', () => {
    const g = new Greeting();
    g.start(true);
    g.start(false);
    g.shown();
    expect(g.take()).toBe(false);
  });
});
