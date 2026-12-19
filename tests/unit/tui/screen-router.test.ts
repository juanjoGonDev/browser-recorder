import { describe, expect, it, vi } from 'vitest';
import type { AppStore } from '../../../src/tui/application/app-store.ts';
import { createScreenRouter } from '../../../src/tui/application/screen-router.ts';
import type { ScreenFlows } from '../../../src/tui/application/screen-router.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';

type ScreenKind = AppState['screen']['kind'];

function setup(kind: ScreenKind, extra: object = {}) {
  const dispatch = vi.fn();
  const store = {
    getState: () => ({ screen: { kind, ...extra } }) as AppState,
    dispatch,
    subscribe: () => () => undefined,
  } satisfies AppStore;
  const flows = {
    certificates: {
      submit: vi.fn(() => Promise.resolve()),
      cancel: vi.fn(),
      answerDelete: vi.fn(() => Promise.resolve()),
    },
    library: {
      submit: vi.fn(() => Promise.resolve()),
      show: vi.fn(() => Promise.resolve()),
      answerDelete: vi.fn(() => Promise.resolve()),
    },
    editor: {
      submit: vi.fn(),
      cancel: vi.fn(),
      answerDiscard: vi.fn(),
      change: vi.fn(),
    },
    recording: {
      submitForm: vi.fn(() => Promise.resolve()),
      answerDiscard: vi.fn(() => Promise.resolve()),
      answerRestart: vi.fn(() => Promise.resolve()),
    },
  };
  const router = createScreenRouter(store, flows as unknown as ScreenFlows);
  return { router, flows, dispatch };
}

describe('src/tui/application/screen-router.ts', () => {
  it.each([
    ['new-recording', 'recording', 'submitForm'],
    ['library', 'library', 'submit'],
    ['certificates', 'certificates', 'submit'],
  ] as const)(
    'submits the %s screen to its own flow',
    async (kind, flow, method) => {
      const { router, flows } = setup(kind);
      await router.submit();
      expect(flows[flow][method as never]).toHaveBeenCalledOnce();
    },
  );

  it('submits nothing on a screen that edits nothing', async () => {
    const { router, flows } = setup('main-menu');
    await router.submit();
    expect(flows.library.submit).not.toHaveBeenCalled();
    expect(flows.certificates.submit).not.toHaveBeenCalled();
    expect(flows.recording.submitForm).not.toHaveBeenCalled();
  });

  it('cancels each screen its own way', async () => {
    const form = setup('new-recording');
    await form.router.cancel();
    expect(form.dispatch).toHaveBeenCalledWith({
      type: 'navigate',
      target: 'main-menu',
    });
    const library = setup('library');
    await library.router.cancel();
    expect(library.dispatch).toHaveBeenCalledWith({ type: 'cancel-mode' });
    const certificates = setup('certificates');
    expect(certificates.router.cancel()).toBeUndefined();
    expect(certificates.flows.certificates.cancel).toHaveBeenCalledOnce();
    const timeline = setup('timeline');
    await timeline.router.cancel();
    expect(timeline.flows.library.show).toHaveBeenCalledOnce();
  });

  it('routes a yes or no to the screen that asked', async () => {
    const recording = setup('recording');
    await recording.router.answerConfirm(true);
    expect(recording.flows.recording.answerDiscard).toHaveBeenCalledWith(true);
    const certificates = setup('certificates');
    await certificates.router.answerConfirm(false);
    expect(certificates.flows.certificates.answerDelete).toHaveBeenCalledWith(
      false,
    );
    const library = setup('library');
    await library.router.answerConfirm(true);
    expect(library.flows.library.answerDelete).toHaveBeenCalledWith(true);
  });

  it('routes a yes or no to the restart when that confirm is open', async () => {
    const asking = setup('recording', { isConfirmingRestart: true });
    await asking.router.answerConfirm(true);
    expect(asking.flows.recording.answerRestart).toHaveBeenCalledWith(true);
    expect(asking.flows.recording.answerDiscard).not.toHaveBeenCalled();
    const discarding = setup('recording', { isConfirmingRestart: false });
    await discarding.router.answerConfirm(false);
    expect(discarding.flows.recording.answerDiscard).toHaveBeenCalledWith(
      false,
    );
    expect(discarding.flows.recording.answerRestart).not.toHaveBeenCalled();
  });

  it.each([
    ['new-recording', { type: 'form-error', message: 'boom' }],
    ['library', { type: 'library-error', message: 'boom' }],
    ['certificates', { type: 'certificates-error', message: 'boom' }],
  ] as const)(
    'reports an unexpected failure on the %s screen',
    (kind, action) => {
      const { router, dispatch } = setup(kind);
      router.report('boom');
      expect(dispatch).toHaveBeenCalledWith(action);
    },
  );

  it('routes enter, esc, a yes or no and a failure to the editor', async () => {
    const { router, flows } = setup('editor');
    await router.submit();
    expect(flows.editor.submit).toHaveBeenCalledOnce();
    await router.cancel();
    expect(flows.editor.cancel).toHaveBeenCalledOnce();
    expect(flows.library.show).not.toHaveBeenCalled();
    await router.answerConfirm(true);
    expect(flows.editor.answerDiscard).toHaveBeenCalledWith(true);
    expect(flows.library.answerDelete).not.toHaveBeenCalled();
    router.report('boom');
    expect(flows.editor.change).toHaveBeenCalledWith({
      kind: 'failed',
      message: 'boom',
    });
  });

  it('has nowhere to report on a screen without an error line', () => {
    const { router, dispatch } = setup('main-menu');
    router.report('boom');
    expect(dispatch).not.toHaveBeenCalled();
  });
});
