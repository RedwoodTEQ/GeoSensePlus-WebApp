import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PointList } from './point-list';

describe('PointList', () => {
  let component: PointList;
  let fixture: ComponentFixture<PointList>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PointList]
    })
    .compileComponents();

    fixture = TestBed.createComponent(PointList);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
