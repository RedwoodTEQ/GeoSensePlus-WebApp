import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import { CreateOutboundClientInput } from '../api/mqtt/mqtt.http';

/**
 * Hand-rolled single-model signal form (shaped for a mechanical swap to
 * Angular 22's `form()` / `[formField]`, matching `data-point-page`).
 */
interface OutboundClientFormModel {
  host: string;
  port: string;
  clientId: string;
}

const INITIAL_MODEL: OutboundClientFormModel = {
  host: '',
  port: '1883',
  clientId: '',
};

@Component({
  selector: 'app-add-outbound-client-dialog',
  imports: [MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Add outbound client</h2>

    <form class="dialog-form" (submit)="onSubmit($event)" novalidate>
      <mat-dialog-content class="dialog-fields">
        <mat-form-field appearance="outline">
          <mat-label>Host</mat-label>
          <input
            matInput
            name="host"
            placeholder="localhost or broker.example.com"
            autocomplete="off"
            required
            [value]="model().host"
            [errorStateMatcher]="hostErrorMatcher"
            (input)="setField('host', $event)"
            (blur)="markTouched('host')"
          />
          @if (showHostError()) {
            <mat-error>{{ hostError() }}</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Port</mat-label>
          <input
            matInput
            name="port"
            type="number"
            min="1"
            max="65535"
            step="1"
            required
            [value]="model().port"
            [errorStateMatcher]="portErrorMatcher"
            (input)="setField('port', $event)"
            (blur)="markTouched('port')"
          />
          @if (showPortError()) {
            <mat-error>{{ portError() }}</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Client ID (optional)</mat-label>
          <input
            matInput
            name="clientId"
            placeholder="Auto-generated if left blank"
            autocomplete="off"
            [value]="model().clientId"
            (input)="setField('clientId', $event)"
          />
          <mat-hint>Leave blank to let the server assign a client ID</mat-hint>
        </mat-form-field>
      </mat-dialog-content>

      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cancel()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="!isValid()">Add client</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .dialog-fields {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: min(380px, 80vw);
      padding-top: 8px;
    }

    mat-form-field {
      width: 100%;
    }
  `,
})
export class AddOutboundClientDialog {
  private readonly dialogRef = inject(
    MatDialogRef<AddOutboundClientDialog, CreateOutboundClientInput | undefined>,
  );

  readonly model = signal<OutboundClientFormModel>(INITIAL_MODEL);
  private readonly touched = signal<ReadonlySet<keyof OutboundClientFormModel>>(new Set());
  private readonly submitted = signal(false);

  readonly hostError = computed<string | null>(() => {
    const host = this.model().host.trim();
    if (!host) {
      return 'Host is required';
    }
    return null;
  });

  readonly portError = computed<string | null>(() => {
    const raw = this.model().port.trim();
    if (!raw) {
      return 'Port is required';
    }
    if (!/^\d+$/.test(raw)) {
      return 'Port must be a whole number';
    }
    const port = Number(raw);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return 'Port must be between 1 and 65535';
    }
    return null;
  });

  readonly isValid = computed(() => this.hostError() === null && this.portError() === null);

  readonly showHostError = computed(
    () => this.hostError() !== null && (this.submitted() || this.touched().has('host')),
  );

  readonly showPortError = computed(
    () => this.portError() !== null && (this.submitted() || this.touched().has('port')),
  );

  readonly hostErrorMatcher: ErrorStateMatcher = {
    isErrorState: () => this.showHostError(),
  };

  readonly portErrorMatcher: ErrorStateMatcher = {
    isErrorState: () => this.showPortError(),
  };

  setField(field: keyof OutboundClientFormModel, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.model.update((prev) => ({ ...prev, [field]: value }));
  }

  markTouched(field: keyof OutboundClientFormModel): void {
    this.touched.update((prev) => {
      const next = new Set(prev);
      next.add(field);
      return next;
    });
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    this.submitted.set(true);
    if (!this.isValid()) {
      return;
    }

    const current = this.model();
    const clientId = current.clientId.trim();
    this.dialogRef.close({
      host: current.host.trim(),
      port: Number(current.port.trim()),
      ...(clientId ? { clientId } : {}),
    });
  }

  cancel(): void {
    this.dialogRef.close(undefined);
  }
}
