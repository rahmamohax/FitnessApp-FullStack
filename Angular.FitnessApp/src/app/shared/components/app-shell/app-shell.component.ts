import { Component, ChangeDetectionStrategy, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { IconComponent } from '../icon/icon.component';
import { AuthService } from '../../../core/services/auth.service';
import { ProfileService } from '../../../core/services/profile.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ExitModalComponent } from '../exit-modal/exit-modal.component';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, ExitModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: 'app-shell.html'
})
export class AppShellComponent implements OnInit {
  authService = inject(AuthService);
  profileService = inject(ProfileService);
  notificationService = inject(NotificationService);
  private destroyRef = inject(DestroyRef);

  isExitModalOpen = signal<boolean>(false);
  isNotificationsOpen = signal<boolean>(false);

  ngOnInit(): void {
    if (this.authService.isAuthenticated()) {
      this.profileService.loadProfile().pipe(
        takeUntilDestroyed(this.destroyRef)
      ).subscribe({ error: () => {} });

      this.notificationService.fetchNotifications().pipe(
        takeUntilDestroyed(this.destroyRef)
      ).subscribe({ error: () => {} });
    }
  }

  toggleNotifications(): void {
    this.isNotificationsOpen.update(v => !v);
    if (this.isNotificationsOpen()) {
      this.notificationService.fetchNotifications().pipe(
        takeUntilDestroyed(this.destroyRef)
      ).subscribe({ error: () => {} });
    }
  }

  onMarkAsRead(id: number): void {
    this.notificationService.markAsRead(id).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({ error: () => {} });
  }

  onMarkAllAsRead(): void {
    this.notificationService.markAllAsRead().pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({ error: () => {} });
  }

  confirmExit(): void {
    this.isExitModalOpen.set(false);
    this.authService.logout();
  }
}
