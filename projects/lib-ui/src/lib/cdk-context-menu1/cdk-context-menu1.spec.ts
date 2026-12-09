import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CdkContextMenu1, ContextMenuItem } from './cdk-context-menu1';

/** two items, one of a host-declared union type to exercise the generic */
type HostAction = 'first' | 'second';

const ITEMS: ContextMenuItem<HostAction>[] = [
  { action: 'first', label: 'First action' },
  { action: 'second', label: 'Second action' },
];

describe('CdkContextMenu1', () => {
  let component: CdkContextMenu1<HostAction>;
  let fixture: ComponentFixture<CdkContextMenu1<HostAction>>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CdkContextMenu1]
    })
    .compileComponents();

    fixture = TestBed.createComponent<CdkContextMenu1<HostAction>>(CdkContextMenu1);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('items', ITEMS);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders one button per item, in order', () => {
    const buttons = fixture.nativeElement.querySelectorAll('button');
    expect(buttons.length).toBe(2);
    expect(buttons[0].textContent.trim()).toBe('First action');
    expect(buttons[1].textContent.trim()).toBe('Second action');
  });

  it('calls the itemPick callback with the picked item\'s action', () => {
    const picked: HostAction[] = [];
    fixture.componentRef.setInput('itemPick', (action: HostAction) => picked.push(action));
    fixture.detectChanges();

    const buttons = fixture.nativeElement.querySelectorAll('button');
    buttons[1].click();

    expect(picked).toEqual(['second']);
  });

  it('renders no buttons for an empty item list', () => {
    fixture.componentRef.setInput('items', []);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('button').length).toBe(0);
  });
});
