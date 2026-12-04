import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';

import { JsonEditor } from './json-editor';

/** Host that binds the editor the same way the group-template page does. */
@Component({
  imports: [JsonEditor],
  template: `<app-json-editor [value]="value()" (valueChange)="value.set($event)" />`,
})
class Host {
  readonly value = signal('{\n  "a": 1\n}');
}

describe('JsonEditor', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();

    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('mounts a CodeMirror editor showing the value', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.cm-editor')).toBeTruthy();
    expect(el.querySelector('.cm-content')?.textContent).toContain('"a": 1');
    // basicSetup wires the line-number gutter
    expect(el.querySelector('.cm-gutters')).toBeTruthy();
  });

  it('pushes external value changes into the editor document', async () => {
    host.value.set('{\n  "b": 2\n}');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.cm-content');
    expect(content?.textContent).toContain('"b": 2');
  });

  it('emits valueChange when the user edits the document', async () => {
    const content: HTMLElement = fixture.nativeElement.querySelector('.cm-content');
    content.focus();

    // CodeMirror handles paste events on its editable content — drive a real
    // edit through it rather than simulating keystrokes.
    const data = new DataTransfer();
    data.setData('text/plain', '"a": 42');
    content.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host.value()).toContain('"a": 42');
  });
});
