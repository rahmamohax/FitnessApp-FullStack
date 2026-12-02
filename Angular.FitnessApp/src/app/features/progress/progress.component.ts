import { Component, ChangeDetectionStrategy, DestroyRef, inject, signal, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ProgressService } from '../../core/services/progress.service';
import { ToastService } from '../../core/services/toast.service';
import { IconComponent } from '../../shared/components/icon/icon.component';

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

  openWeightModal = signal<boolean>(false);
  newWeight = 82.0;
  newWeightNotes = 'Weekly check-in';

  ngOnInit(): void {
    this.progressService.loadDashboard().pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({ error: () => {} });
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
