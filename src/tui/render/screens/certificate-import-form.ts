import type {
  CertificatesScreen,
  ImportLabelMode,
  ImportSourceMode,
} from '../../domain/app-state.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import {
  describeCertificateStatus,
  formatExpiry,
  hideIdentifier,
} from '../certificate-status-label.ts';
import { renderField } from '../field-view.ts';
import {
  REQUIRED,
  SPACER,
  cuttableBlock,
  fitBody,
  type BodyBlock,
} from '../fit-body.ts';
import type { RenderContext, ScreenView } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import { indentedErrorLines } from './wrapped-error.ts';

const FIELD_INDENT = 4;
const PREVIEW_TITLE_WIDTH = 12;
const SOURCE_HELP = 'The password is only used to read the file once.';
const LABEL_HELP = 'Edit the label if you like, then press Enter to save.';

const SOURCE_HINTS: readonly KeyHint[] = [
  { key: 'tab', label: 'next field' },
  { key: 'enter', label: 'inspect' },
  { key: 'esc', label: 'cancel' },
];

const LABEL_HINTS: readonly KeyHint[] = [
  { key: 'enter', label: 'save' },
  { key: 'esc', label: 'cancel' },
];

interface FieldLine {
  readonly title: string;
  readonly field: ImportSourceMode['path'];
  readonly isFocused: boolean;
  readonly isMasked: boolean;
  readonly placeholder: string;
}

function fieldLines(spec: FieldLine, context: RenderContext): string[] {
  const { style } = context;
  const title = spec.isFocused
    ? style.bold(spec.title)
    : style.muted(spec.title);
  const text = renderField(
    {
      field: spec.field,
      width: context.width - FIELD_INDENT,
      isFocused: spec.isFocused,
      placeholder: spec.placeholder,
      isMasked: spec.isMasked,
    },
    style,
  );
  const bar = spec.isFocused ? style.accent('▌') : style.muted('│');
  return [`  ${title}`, `  ${bar} ${text}`];
}

const OPTIONAL_RANK = 1;
const SPACE: BodyBlock = { lines: [''], rank: SPACER };

/**
 * The error is wrapped to the width and every row it needs is reserved: the
 * form drops its spacers, then its other fields, before it cuts the error
 * after its first rows with a visible `…`.
 */
function messageBlock(
  error: string | null,
  help: string,
  context: RenderContext,
): BodyBlock {
  if (error === null) {
    return { lines: [`  ${context.style.muted(help)}`], rank: OPTIONAL_RANK };
  }
  return cuttableBlock(indentedErrorLines(error, 2, context), context.width);
}

function fieldBlock(spec: FieldLine, context: RenderContext): BodyBlock {
  const lines = fieldLines(spec, context);
  return {
    lines,
    rank: spec.isFocused ? REQUIRED : OPTIONAL_RANK,
    ...(spec.isFocused ? { compact: lines.slice(1) } : {}),
  };
}

function sourceView(
  mode: ImportSourceMode,
  error: string | null,
  context: RenderContext,
): ScreenView {
  return {
    title: 'Import certificate',
    body: fitBody(
      [
        fieldBlock(
          {
            title: 'Certificate file (.p12 or .pfx)',
            field: mode.path,
            isFocused: mode.focus === 'path',
            isMasked: false,
            placeholder: '/path/to/certificate.p12',
          },
          context,
        ),
        SPACE,
        fieldBlock(
          {
            title: 'Password',
            field: mode.password,
            isFocused: mode.focus === 'password',
            isMasked: true,
            placeholder: '',
          },
          context,
        ),
        SPACE,
        messageBlock(error, SOURCE_HELP, context),
      ],
      context.height,
    ),
    hints: SOURCE_HINTS,
  };
}

function previewLine(
  title: string,
  value: string,
  context: RenderContext,
): string {
  return `  ${context.style.muted(title.padEnd(PREVIEW_TITLE_WIDTH))}${sanitize(value)}`;
}

function labelView(
  mode: ImportLabelMode,
  error: string | null,
  context: RenderContext,
): ScreenView {
  const { preview } = mode;
  const status = describeCertificateStatus(preview.status, preview.daysLeft);
  const previews = [
    previewLine('Certificate', hideIdentifier(preview.commonName), context),
    previewLine('Expires', formatExpiry(preview.validTo), context),
    previewLine('Status', status, context),
  ];
  return {
    title: 'Import certificate',
    body: fitBody(
      [
        { lines: previews, rank: OPTIONAL_RANK },
        SPACE,
        fieldBlock(
          {
            title: 'Label',
            field: mode.label,
            isFocused: true,
            isMasked: false,
            placeholder: '',
          },
          context,
        ),
        messageBlock(error, LABEL_HELP, context),
      ],
      context.height,
    ),
    hints: LABEL_HINTS,
  };
}

/** The two import steps; the caller picks this only for an import mode. */
export function renderImportForm(
  screen: CertificatesScreen & {
    readonly mode: ImportSourceMode | ImportLabelMode;
  },
  context: RenderContext,
): ScreenView {
  return screen.mode.kind === 'import-source'
    ? sourceView(screen.mode, screen.error, context)
    : labelView(screen.mode, screen.error, context);
}
