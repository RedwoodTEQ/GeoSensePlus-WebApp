import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { firstValueFrom } from 'rxjs';

import {
  // aliased: the component class itself is also called GroupTemplate
  GroupTemplate as GroupTemplateModel,
  GroupTemplateHttpService,
} from '../api/point-group-template/point-group-template.http';
import { JsonEditor } from '../shared/json-editor/json-editor';
import { ConfirmDialog, ConfirmDialogData } from '../connection-page/confirm-dialog';

/**
 * Editable subset of a group template — deliberately kept in a single model
 * signal with the same shape that Angular 22's signal-forms `form()` wraps,
 * so the eventual swap to `form()` / `[formField]` stays mechanical.
 * `definitionText` is the pretty-printed jsonb shown in the code editor.
 */
interface GroupTemplateFormModel {
  name: string;
  description: string;
  definitionText: string;
}

const EMPTY_MODEL: GroupTemplateFormModel = { name: '', description: '', definitionText: '' };

/** Pretty-print the jsonb definition for display in the editor. */
function toDefinitionText(definition: unknown): string {
  return JSON.stringify(definition ?? null, null, 2);
}

@Component({
  selector: 'app-group-template',
  imports: [
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    JsonEditor,
  ],
  templateUrl: './group-template.html',
  styleUrl: './group-template.scss',
})
export class GroupTemplate {
  private readonly api = inject(GroupTemplateHttpService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);

  /** route parameter (:id) — arrives as a string */
  readonly id = input.required<string>();
  readonly templateId = computed(() => Number(this.id()));

  // state comes from the HTTP façade
  readonly template = this.api.template;
  readonly loading = this.api.loading;
  readonly saving = this.api.saving;
  readonly deleting = this.api.deleting;
  readonly error = this.api.error;
  readonly hasError = this.api.hasError;

  // form state
  readonly model = signal<GroupTemplateFormModel>(EMPTY_MODEL);

  /** last loaded/saved values — the baseline `dirty` compares against */
  private readonly savedModel = signal<GroupTemplateFormModel>(EMPTY_MODEL);

  readonly dirty = computed(() => {
    const model = this.model();
    const saved = this.savedModel();
    return (
      model.name !== saved.name ||
      model.description !== saved.description ||
      model.definitionText !== saved.definitionText
    );
  });

  /** Parse error of the definition text, or null when it is valid JSON. */
  readonly jsonError = computed<string | null>(() => {
    try {
      JSON.parse(this.model().definitionText);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Invalid JSON';
    }
  });

  readonly canSave = computed(
    () =>
      this.dirty() &&
      this.jsonError() === null &&
      this.model().name.trim().length > 0 &&
      !this.saving(),
  );

  constructor() {
    // (re)load whenever the routed id changes
    effect(() => {
      const templateId = this.templateId();
      void this.loadTemplate(templateId);
    });
  }

  async loadTemplate(templateId: number): Promise<void> {
    try {
      const template = await firstValueFrom(this.api.getTemplate(templateId));
      this.syncForm(template);
    } catch {
      // error is already surfaced through the api.error signal
    }
  }

  /** Push an edited field from a template input event into the model. */
  setField(field: keyof Pick<GroupTemplateFormModel, 'name' | 'description'>, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.model.update((model) => ({ ...model, [field]: value }));
  }

  /** Push an edit from the JSON editor into the model. */
  onDefinitionChange(text: string): void {
    this.model.update((model) => ({ ...model, definitionText: text }));
  }

  async save(): Promise<void> {
    if (!this.canSave()) return;

    const { name, description, definitionText } = this.model();
    const trimmed = definitionText.trim();
    const definition = trimmed.length > 0 ? JSON.parse(trimmed) : undefined;

    try {
      const template = await firstValueFrom(
        this.api.updateTemplate(this.templateId(), { name: name.trim(), description, definition }),
      );
      this.syncForm(template);
    } catch {
      // error is already surfaced through the api.error signal
    }
  }

  /** Discard edits and return to the last loaded/saved values. */
  reset(): void {
    this.model.set(this.savedModel());
  }

  async confirmDelete(): Promise<void> {
    if (this.deleting()) return;

    const name = this.template()?.name ?? `#${this.templateId()}`;
    const confirmed = await this.openConfirm({
      title: 'Delete group template?',
      message: `Delete template "${name}"? Points using this template will lose their group definition.`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });

    if (!confirmed) return;

    try {
      await firstValueFrom(this.api.deleteTemplate(this.templateId()));
      await this.router.navigate(['/group-templates']);
    } catch {
      // error is already surfaced through the api.error signal
    }
  }

  dismissError(): void {
    this.api.clearError();
  }

  private async openConfirm(data: ConfirmDialogData): Promise<boolean> {
    const dialogRef = this.dialog.open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
      data,
    });
    return (await firstValueFrom(dialogRef.afterClosed())) === true;
  }

  private syncForm(template: GroupTemplateModel): void {
    const model: GroupTemplateFormModel = {
      name: template.name,
      description: template.description,
      definitionText: toDefinitionText(template.definition),
    };
    this.model.set(model);
    this.savedModel.set(model);
  }
}
