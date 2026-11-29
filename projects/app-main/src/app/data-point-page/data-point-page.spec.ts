import { ComponentFixture, TestBed } from '@angular/core/testing';

import { DataPointPage } from './data-point-page';

describe('DataPointPage', () => {
  let component: DataPointPage;
  let fixture: ComponentFixture<DataPointPage>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DataPointPage]
    })
    .compileComponents();

    fixture = TestBed.createComponent(DataPointPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
