export const managedControlPrelude = String.raw`const CONTINUE_CONTROL_LINE = /^continue (\d+)$/u;

function createManagedControl(options) {
  let pausedStep = null;
  let resumePaused = null;
  return {
    pauseForHuman(step) {
      return new Promise((resolve) => {
        pausedStep = step;
        resumePaused = resolve;
        options.print('::pause ' + step);
      });
    },
    deliver(line) {
      const match = CONTINUE_CONTROL_LINE.exec(line.trim());
      if (match === null) return options.deliverDialog(line);
      const step = Number(match[1]);
      if (pausedStep !== step || resumePaused === null) return false;
      const resume = resumePaused;
      pausedStep = null;
      resumePaused = null;
      options.print('::resume ' + step);
      resume();
      return true;
    },
  };
}
`;
