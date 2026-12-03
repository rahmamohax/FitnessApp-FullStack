import { Component, ChangeDetectionStrategy, DestroyRef, inject, signal, computed, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BehaviorSubject, switchMap } from 'rxjs';
import { ProgressService } from '../../core/services/progress.service';
import { ToastService } from '../../core/services/toast.service';
import { ProgressPeriod } from '../../core/models/progress.models';
import { IconComponent } from '../../shared/components/icon/icon.component';

interface ChartPoint {
  x: number;
  y: number;
  weight: number;
  date: string;
}

@Component({
  selector: 'app-progress',
  imports: [FormsModule, IconComponent, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './progress.html'
})
export class ProgressComponent implements OnInit {
  progressService = inject(ProgressService);
  private toastService = inject(ToastService);
  private destroyRef = inject(DestroyRef);

  readonly periods: ProgressPeriod[] = ['Weekly', 'Monthly', 'Yearly', 'All'];
  selectedPeriod = signal<ProgressPeriod>('Monthly');
  isLoading = signal<boolean>(false);

  openWeightModal = signal<boolean>(false);
  newWeight = 82.0;
  newWeightNotes = 'Weekly check-in';

  private periodTrigger$ = new BehaviorSubject<ProgressPeriod>('Monthly');

  readonly weightChartData = computed<{
    points: ChartPoint[];
    polyline: string;
    areaPath: string;
    minWeight: number;
    maxWeight: number;
  } | null>(() => {
    const entries = [...this.progressService.weightHistory()].reverse();
    if (entries.length < 2) return null;

    const weights = entries.map(e => e.weight);
    const minW = Math.min(...weights);
    const maxW = Math.max(...weights);
    const range = maxW - minW || 1;
    const width = 600;
    const height = 160;
    const padX = 24;
    const padY = 20;

    const points: ChartPoint[] = entries.map((entry, idx) => {
      const x = padX + (idx / (entries.length - 1)) * (width - padX * 2);
      const y = height - padY - ((entry.weight - minW) / range) * (height - padY * 2);
      return { x: Math.round(x), y: Math.round(y), weight: entry.weight, date: entry.date };
    });

    const polyline = points.map(p => `${p.x},${p.y}`).join(' ');
    const areaPath = `M ${points[0].x},${height - padY} L ${points.map(p => `${p.x},${p.y}`).join(' L ')} L ${points[points.length - 1].x},${height - padY} Z`;

    return {
      points,
      polyline,
      areaPath,
      minWeight: Math.round(minW * 10) / 10,
      maxWeight: Math.round(maxW * 10) / 10
    };
  });

  ngOnInit(): void {
    this.periodTrigger$.pipe(
      switchMap(period => {
        this.isLoading.set(true);
        return this.progressService.loadFullProgressAnalytics(period);
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: () => this.isLoading.set(false),
      error: () => this.isLoading.set(false)
    });
  }

  selectPeriod(period: ProgressPeriod): void {
    if (this.selectedPeriod() === period) return;
    this.selectedPeriod.set(period);
    this.periodTrigger$.next(period);
  }

  unlockedAchievementsCount(): number {
    return this.progressService.achievements().filter(a => a.isUnlocked).length;
  }

  submitWeight(): void {
    if (this.newWeight < 40 || this.newWeight > 200) {
      this.toastService.error('Please enter a valid weight between 40 and 200 kg.');
      return;
    }

    this.progressService.logWeight(this.newWeight, this.newWeightNotes).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (res) => {
        if (res.isSuccess) {
          this.toastService.success(`Logged ${this.newWeight} kg successfully!`, 'Weight Recorded');
          this.openWeightModal.set(false);
        }
      },
      error: () => {
        // Error notification handled globally by errorInterceptor
      }
    });
  }
}
