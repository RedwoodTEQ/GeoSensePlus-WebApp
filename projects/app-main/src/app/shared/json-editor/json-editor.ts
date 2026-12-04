import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  ViewEncapsulation,
  effect,
  input,
  output,
  viewChild,
} from '@angular/core';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { indentUnit } from '@codemirror/language';
import { linter } from '@codemirror/lint';
import { basicSetup } from 'codemirror';
import { json, jsonParseLinter } from '@codemirror/lang-json';

/**
 * Thin Angular wrapper around a CodeMirror 6 editor for JSON content.
 *
 * `basicSetup` provides line numbers, code folding (fold gutter + keymap),
 * history, search, bracket matching and syntax highlighting;
 * `@codemirror/lang-json` adds the JSON language; the parse linter
 * underlines invalid JSON as the user types.
 *
 * The document text flows through `value` / `valueChange` — the parent owns
 * the model and validation (it decides when the text is saveable).
 */
@Component({
  selector: 'app-json-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // CodeMirror injects its own DOM below the host node, outside Angular's
  // emulated encapsulation — a None encapsulation with a `.json-editor`
  // prefix keeps those styles scoped without ::ng-deep.
  encapsulation: ViewEncapsulation.None,
  template: `<div #host class="json-editor"></div>`,
  styles: `
    .json-editor {
      height: 100%;

      .cm-editor {
        height: 100%;
        background: var(--mat-sys-surface-container-low);
        border: 1px solid var(--mat-sys-outline-variant);
      }

      .cm-scroller {
        overflow: auto;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 13px;
        line-height: 1.55;
      }

      .cm-gutters {
        background: var(--mat-sys-surface-container-low);
        border-right: 1px solid var(--mat-sys-outline-variant);
        color: var(--mat-sys-on-surface-variant);
      }

      .cm-activeLine,
      .cm-activeLineGutter {
        background: color-mix(in srgb, var(--mat-sys-primary) 6%, transparent);
      }

      .cm-content {
        caret-color: var(--mat-sys-primary);
      }

      .cm-selectionBackground,
      &.cm-focused .cm-selectionBackground {
        background: color-mix(in srgb, var(--mat-sys-primary) 20%, transparent) !important;
      }

      .cm-foldPlaceholder {
        background: var(--mat-sys-surface-container-high);
        border: 1px solid var(--mat-sys-outline-variant);
        color: var(--mat-sys-on-surface-variant);
      }
    }
  `,
})
export class JsonEditor implements AfterViewInit, OnDestroy {
  /** Document text. External changes are pushed into the editor. */
  readonly value = input<string>('');

  /** Emits on every edit with the full document text. */
  readonly valueChange = output<string>();

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');

  private view: EditorView | null = null;

  constructor() {
    // Push external value changes (e.g. a template finishing loading) into
    // the editor. Edits made inside the editor never re-dispatch: by the
    // time this effect runs the document already equals `value()`.
    effect(() => {
      const value = this.value();
      const view = this.view;
      if (view && view.state.doc.toString() !== value) {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: value },
        });
      }
    });
  }

  ngAfterViewInit(): void {
    this.view = new EditorView({
      parent: this.host().nativeElement,
      state: EditorState.create({
        doc: this.value(),
        extensions: [
          basicSetup,
          json(),
          linter(jsonParseLinter()),
          indentUnit.of('  '),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              this.valueChange.emit(update.state.doc.toString());
            }
          }),
        ],
      }),
    });
  }

  ngOnDestroy(): void {
    this.view?.destroy();
    this.view = null;
  }
}
