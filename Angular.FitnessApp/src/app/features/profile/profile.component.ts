import { Component, ChangeDetectionStrategy, DestroyRef, inject, signal, OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ProfileService } from '../../core/services/profile.service';
import { AuthService } from '../../core/services/auth.service';
import { FceService } from '../../core/services/fce.service';
import { SubscriptionService } from '../../core/services/subscription.service';
import { SubscriptionTier } from '../../core/models/subscription.models';
import { ToastService } from '../../core/services/toast.service';
import { ActivityLevel, FitnessGoal, RecalculateMetricsResponse } from '../../core/models/fce.models';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { ExitModalComponent } from '../../shared/components/exit-modal/exit-modal.component';
import { UserProfile } from '../../core/models/profile.models';

@Component({
  selector: 'app-profile',
  imports: [FormsModule, DatePipe, IconComponent, ExitModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile.html'
})
export class ProfileComponent implements OnInit {
  profileService = inject(ProfileService);
  authService = inject(AuthService);
  subscriptionService = inject(SubscriptionService);
  private fceService = inject(FceService);
  private toastService = inject(ToastService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  isUploadingPicture = signal<boolean>(false);
  isRecalculating = signal<boolean>(false);
  isChangingPassword = signal<boolean>(false);
  isCancelingSubscription = signal<boolean>(false);
  openEditInfoModal = signal<boolean>(false);
  openEditWeightModal = signal<boolean>(false);
  openEditGoalModal = signal<boolean>(false);
  openEditActivityModal = signal<boolean>(false);
  openRecalculateModal = signal<boolean>(false);
  openChangePasswordModal = signal<boolean>(false);
  recalculationResult = signal<RecalculateMetricsResponse | null>(null);
  openSubscriptionModal = signal<boolean>(false);
  confirmCancelSubscription = signal<boolean>(false);
  openExitModal = signal<boolean>(false);

  // Recalculation form values
  recalcNewWeight: number | null = null;
  recalcReason = 'Weight check-in update';

  // Change password form values
  currentPassword = '';
  newPassword = '';
  confirmNewPassword = '';

  // Form values
  editFirstName = this.profileService.profile().firstName;
  editLastName = this.profileService.profile().lastName;
  editEmail = this.profileService.profile().email;
  editPhone = this.profileService.profile().phoneNumber;
  editWeightValue = this.profileService.profile().weight;
  editGoalValue = this.profileService.profile().goal;
  editActivityValue = this.profileService.profile().activityLevel;

  goalChoices = [
    { value: FitnessGoal.LoseWeight, label: 'Lose Weight & Cut Fat' },
    { value: FitnessGoal.GetFitter, label: 'Get Fitter & Athletic' },
    { value: FitnessGoal.GainWeight, label: 'Gain Muscle Mass' },
    { value: FitnessGoal.GainMoreFlexible, label: 'Flexibility & Core Mobility' },
    { value: FitnessGoal.LearnTheBasic, label: 'Learn Exercise Basics' }
  ];

  activityChoices = [
    { value: ActivityLevel.Rookie, label: 'Rookie', desc: 'Sedentary work, little daily activity' },
    { value: ActivityLevel.Beginner, label: 'Beginner', desc: '1-2 light training sessions/week' },
    { value: ActivityLevel.Intermediate, label: 'Intermediate', desc: '3-4 vigorous workouts/week' },
    { value: ActivityLevel.Advance, label: 'Advance', desc: '5-6 heavy training sessions/week' },
    { value: ActivityLevel.TrueBeast, label: 'True Beast', desc: 'Heavy athletic double days' }
  ];

  ngOnInit(): void {
    const currentUser = this.authService.currentUser();
    if (!currentUser?.isProfileComplete) {
      this.router.navigate(['/questionnaire']);
      return;
    }

    const p = this.profileService.profile();
    this.syncEditFields(p);

    this.profileService.loadProfile().pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (profile) => {
        this.syncEditFields(profile);
      },
      error: () => {}
    });

    this.profileService.loadSettings().pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({ error: () => {} });

    this.subscriptionService.getStatus().pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (res) => {
        if (res.isSuccess && res.data) {
          const activePremium =
            res.data.status?.toLowerCase() === 'active' &&
            res.data.tier?.toLowerCase() === 'premium';
          this.profileService.upgradeSubscription(activePremium ? 'Pro' : 'Free');
        }
      },
      error: () => {}
    });
  }

  private syncEditFields(p: UserProfile): void {
    if (!p) return;
    this.editFirstName = p.firstName || '';
    this.editLastName = p.lastName || '';
    this.editEmail = p.email || '';
    this.editPhone = p.phoneNumber || '';
    if (p.weight > 0) this.editWeightValue = p.weight;
    if (p.goal !== FitnessGoal.None) this.editGoalValue = p.goal;
    if (p.activityLevel !== ActivityLevel.None) this.editActivityValue = p.activityLevel;
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const file = input.files[0];
    if (!file.type.startsWith('image/')) {
      this.toastService.error('Please select an image file (PNG, JPG, WEBP).', 'Invalid File');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      this.toastService.error('File size exceeds the 10MB limit.', 'File Too Large');
      return;
    }

    this.isUploadingPicture.set(true);

    this.profileService.uploadProfilePicture(file).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (res) => {
        this.isUploadingPicture.set(false);
        if (res.isSuccess) {
          this.toastService.success('Profile picture updated successfully!', 'Avatar Updated');
        }
      },
      error: () => {
        this.isUploadingPicture.set(false);
      },
    });
  }

  saveProfileInfo(): void {
    const firstName = (this.editFirstName || '').trim();
    const lastName = (this.editLastName || '').trim();
    const email = (this.editEmail || '').trim();
    const phone = (this.editPhone || '').trim();

    if (firstName.length < 2 || firstName.length > 50) {
      this.toastService.error('First name must be between 2 and 50 characters.', 'Validation Error');
      return;
    }

    if (lastName.length < 2 || lastName.length > 50) {
      this.toastService.error('Last name must be between 2 and 50 characters.', 'Validation Error');
      return;
    }

    const emailRegex = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
    if (!email || !emailRegex.test(email)) {
      this.toastService.error('A valid email address is required.', 'Validation Error');
      return;
    }

    const egyptianPhoneRegex = /^(\+20|0)?1[0125]\d{8}$/;
    if (!phone || !egyptianPhoneRegex.test(phone)) {
      this.toastService.error('A valid Egyptian phone number is required (e.g., 01012345678 or +201012345678).', 'Validation Error');
      return;
    }

    this.profileService.updateProfile({
      firstName,
      lastName,
      email,
      phoneNumber: phone
    }).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (res) => {
        if (res.isSuccess) {
          this.toastService.success('Profile details updated successfully.', 'Profile Saved');
          this.openEditInfoModal.set(false);
        }
      },
      error: () => {
        // Handled globally by errorInterceptor
      }
    });
  }

  saveWeight(): void {
    const newWeight = Number(this.editWeightValue);
    this.profileService.updateMetrics({ weight: newWeight }).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: () => {
        this.toastService.success(`Weight updated to ${newWeight} kg. Metrics recalibrated!`, 'Metrics Updated');
        this.openEditWeightModal.set(false);
      },
      error: () => {}
    });
  }

  saveGoal(): void {
    this.profileService.updateMetrics({ goal: this.editGoalValue }).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: () => {
        this.toastService.success(`Fitness goal set to "${this.editGoalValue}"!`, 'Goal Updated');
        this.openEditGoalModal.set(false);
      },
      error: () => {}
    });
  }

  saveActivity(): void {
    this.profileService.updateMetrics({ activityLevel: this.editActivityValue }).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: () => {
        this.toastService.success(`Activity level adjusted to "${this.editActivityValue}"!`, 'Activity Recalibrated');
        this.openEditActivityModal.set(false);
      },
      error: () => {}
    });
  }

  openRecalculateWorkflow(): void {
    const currentWeight = this.profileService.profile().weight;
    this.recalcNewWeight = currentWeight >= 40 && currentWeight <= 200 ? currentWeight : null;
    this.recalcReason = 'Periodic fitness recalibration';
    this.recalculationResult.set(null);
    this.openRecalculateModal.set(true);
  }

  runRecalculation(): void {
    if (this.isRecalculating()) return;

    const newWeight = this.recalcNewWeight !== null && this.recalcNewWeight !== undefined
      ? Number(this.recalcNewWeight)
      : undefined;

    if (newWeight !== undefined && (Number.isNaN(newWeight) || newWeight < 40 || newWeight > 200)) {
      this.toastService.error('Weight must be between 40 and 200 kg.', 'Validation Error');
      return;
    }

    this.isRecalculating.set(true);
    this.fceService.recalculateMetrics({
      newWeight,
      reason: this.recalcReason.trim() || undefined,
      triggeredBy: 'UserProfile'
    }).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (res) => {
        this.isRecalculating.set(false);
        if (res.isSuccess && res.data) {
          this.recalculationResult.set(res.data);
          this.profileService.loadProfile(true).pipe(
            takeUntilDestroyed(this.destroyRef)
          ).subscribe({ error: () => {} });
          this.toastService.success(
            res.data.planReassignment
              ? 'Metrics recalculated and your fitness plan was automatically reassigned!'
              : 'Metabolic metrics recalculated successfully.',
            'Metrics Updated'
          );
        }
      },
      error: () => {
        this.isRecalculating.set(false);
      }
    });
  }

  toggleSetting(key: 'notificationsEnabled' | 'soundEffects'): void {
    const current = this.profileService.settings()[key];
    this.profileService.updateSettings({ [key]: !current }).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: () => this.toastService.info('Preferences updated'),
      error: () => {}
    });
  }

  changeUnit(unit: 'metric' | 'imperial'): void {
    this.profileService.updateSettings({ units: unit }).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: () => this.toastService.info(`Units switched to ${unit}`),
      error: () => {}
    });
  }

  confirmSignOut(): void {
    this.openExitModal.set(false);
    this.authService.logout();
    this.toastService.info('You have logged out.');
  }

  upgradeTier(tier: 'Pro' | 'Elite'): void {
    const durationMonths = tier === 'Elite' ? 12 : 1;
    this.subscriptionService.upgradeToPremium(SubscriptionTier.Premium, durationMonths).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (res) => {
        if (res.isSuccess) {
          this.profileService.upgradeSubscription(tier);
          this.confirmCancelSubscription.set(false);
          this.toastService.success(`Your Premium subscription (${durationMonths} month${durationMonths > 1 ? 's' : ''}) is now active!`, 'Upgraded');
          this.openSubscriptionModal.set(false);
        }
      },
      error: () => {
        // Handled by global errorInterceptor, state is not altered
      }
    });
  }

  cancelCurrentSubscription(): void {
    if (this.isCancelingSubscription()) return;
    this.isCancelingSubscription.set(true);

    this.subscriptionService.cancelSubscription().pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (res) => {
        this.isCancelingSubscription.set(false);
        if (res.isSuccess) {
          this.profileService.upgradeSubscription('Free');
          this.confirmCancelSubscription.set(false);
          this.toastService.info('Your Premium subscription has been canceled.', 'Subscription Canceled');
          this.openSubscriptionModal.set(false);
        }
      },
      error: () => {
        this.isCancelingSubscription.set(false);
      }
    });
  }

  openChangePasswordWorkflow(): void {
    this.currentPassword = '';
    this.newPassword = '';
    this.confirmNewPassword = '';
    this.openChangePasswordModal.set(true);
  }

  submitChangePassword(): void {
    if (this.isChangingPassword()) return;

    if (!this.currentPassword.trim()) {
      this.toastService.error('Current password is required.', 'Validation Error');
      return;
    }

    const strongPasswordRegex = /^(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z0-9]).{6,}$/;
    if (!strongPasswordRegex.test(this.newPassword)) {
      this.toastService.error(
        'Password must be at least 6 characters with an uppercase letter, a digit, and a special character.',
        'Validation Error'
      );
      return;
    }

    if (this.newPassword !== this.confirmNewPassword) {
      this.toastService.error('New password and confirmation do not match.', 'Validation Error');
      return;
    }

    this.isChangingPassword.set(true);
    this.profileService.changePassword({
      currentPassword: this.currentPassword,
      newPassword: this.newPassword,
      confirmPassword: this.confirmNewPassword
    }).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (res) => {
        this.isChangingPassword.set(false);
        if (res.isSuccess) {
          this.toastService.success('Your password has been updated.', 'Password Changed');
          this.openChangePasswordModal.set(false);
        }
      },
      error: () => {
        this.isChangingPassword.set(false);
      }
    });
  }
}
