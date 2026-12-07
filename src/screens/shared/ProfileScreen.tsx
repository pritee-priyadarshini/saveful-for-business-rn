import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  Image,
  Linking,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { pickSquareImage } from '@/utils/pickSquareImage';
import { Picker } from '@react-native-picker/picker';

import { AppText } from '../../components/AppText';
import { Screen } from '../../components/Screen';
import { Card } from '../../components/Card';
import {
  LocationSetupModal,
  type SelectedLocation,
} from '../../components/LocationSetupModal';
import { useAppContext } from '../../store/AppContext';

import { spacing } from '../../theme/spacing';
import { InputField } from '@/components/InputField';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '@/navigation/AppNavigator';
import { useSubmitLock } from '@/hooks/useSubmitLock';
import { palette } from '@/theme/colors';
import { useCharityStore } from '@/store/charityStore';
import { useAuthStore } from '@/store/authStore';
import { showErrorAlert, showSuccessAlert, showInfoAlert } from '@/utils/apiError';
import { showConfirmAlert } from '@/store/appAlertStore';
import { NotificationPermissionSettings } from '@/components/NotificationPermissionSettings';
import { useConsolidatedAccess } from '@/hooks/useConsolidatedAccess';
import { GuideToggleRow } from '@/components/guide';
import { useWhatsNewStore } from '@/store/whatsNewStore';
import { useGuideStore } from '@/store/guideStore';
import { authService } from '@/services/auth.service';
import { organizationService } from '@/services/organization.service';
import { sitesService } from '@/services/sites.service';
import { useTransparentStatusBar } from '@/hooks/useTransparentStatusBar';
import { StatusBar } from 'expo-status-bar';
import {
  resolveProfileDisplayAddress,
  resolveProfilePickupRadiusKm,
  DEFAULT_PICKUP_RADIUS_KM,
} from '@/utils/authSession';
import {
  normalizeAuthProfile,
  resolveProfileCoordinates,
} from '@/utils/coordinates';
import { fetchCurrentLocation } from '@/utils/currentLocation';
import { hp, normalize, useResponsiveLayout, wp } from '@/utils/responsive';
import { formatPhoneForDisplay } from '@/data/countryCodes';

/** Phone-capped vertical sizes — tablet must match mobile header/support overlap. */
const PHONE_HP_CAP = 812;
const phoneHp = (p: number) => (PHONE_HP_CAP * p) / 100;
const TABLET_HEADER_H = phoneHp(25);
const TABLET_SCROLL_PAD_TOP = phoneHp(10);
const TABLET_HEADER_CONTENT_MT = -(TABLET_HEADER_H - spacing.xl);

/** Local gallery/crop URIs (not remote https). */
function isLocalImageUri(uri: string | null | undefined): boolean {
  if (!uri?.trim()) return false;
  const value = uri.trim();
  return !(value.startsWith('http://') || value.startsWith('https://'));
}

function buildProfileForm(
  authUser: ReturnType<typeof useAuthStore.getState>['authUser'],
  options?: { preferOrganisation?: boolean },
) {
  const org = authUser?.profile?.organisation;
  const preferOrganisation = options?.preferOrganisation === true;
  const coords = resolveProfileCoordinates(normalizeAuthProfile(authUser), {
    preferOrganisation,
  });

  return {
    firstName: authUser?.profile?.user?.firstName || '',
    lastName: authUser?.profile?.user?.lastName || '',
    email: authUser?.profile?.user?.email || '',
    mobile: formatPhoneForDisplay(authUser?.profile?.user?.phoneNumber),
    businessName: org?.name || '',
    address: resolveProfileDisplayAddress(authUser?.profile, { preferOrganisation }),
    registration: org?.registrationNumber || '',
    venueType: org?.venueType || '',
    branding: org?.brandName || '',
    radius: resolveProfilePickupRadiusKm(authUser?.profile),
    latitude: coords?.lat ?? null,
    longitude: coords?.lng ?? null,
  };
}

export function ProfileScreen() {
  useTransparentStatusBar('light');
  const r = useResponsiveLayout();
  const isTablet = r.isTablet;
  const { currentProfile, authUser } = useAppContext();
  const { updateLocation } = useCharityStore();
  const refreshProfile = useAuthStore((s) => s.refreshProfile);
  type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

  const navigation = useNavigation<NavigationProp>();
  const canGoBack = navigation.canGoBack();

  const contentColumn = isTablet
    ? {
        width: '100%' as const,
        maxWidth: r.contentMaxWidth,
        alignSelf: 'center' as const,
        paddingHorizontal: r.pagePadH,
      }
    : null;

  const [openSection, setOpenSection] = useState<string | null>(null);
  const { submitting, withLock } = useSubmitLock();
  const [logo, setLogo] = useState<string | null>(
    currentProfile.logo || authUser?.profile?.organisation?.logoUrl || null,
  );
  const [locationModalVisible, setLocationModalVisible] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      refreshProfile().catch(() => undefined);
    }, [refreshProfile]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshProfile();
    } catch {
      // Silent — profile may still show cached data.
    } finally {
      setRefreshing(false);
    }
  }, [refreshProfile]);

  useEffect(() => {
    const remoteLogo = currentProfile.logo || authUser?.profile?.organisation?.logoUrl || null;

    setLogo((current) => {
      // Once the server has a logo URL, prefer it over a local file URI
      // so headers across the app stay in sync after upload.
      if (remoteLogo && isLocalImageUri(current)) return remoteLogo;
      if (isLocalImageUri(current)) return current;
      return remoteLogo ?? current;
    });
  }, [currentProfile.logo, authUser?.profile?.organisation?.logoUrl]);

  const rawCreatedAt =
    authUser?.profile?.organisation?.createdAt ||
    authUser?.profile?.user?.createdAt;
  const sinceDate = rawCreatedAt
    ? new Date(rawCreatedAt).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
    : '';

  const selectedSiteId = authUser?.profile?.sites?.[0]?.id;

  const pickImage = async () => {
    try {
      const uri = await pickSquareImage();
      if (uri) {
        setLogo(uri);
      }
    } catch (error: any) {
      showErrorAlert('Please try again.', 'Image selection failed');
    }
  };

  const editLogo = async () => {
    if (!logo) return;
    await pickImage();
  };

  const removeLogo = () => {
    setLogo(null);
  };

  const { selectedRole, logout } = useAppContext();
  const {
    canManage: canManageCollections,
    hasAccess: hasCollectionAccess,
    siteIdsWithOpenCollections,
  } = useConsolidatedAccess();
  // Anyone who uses Consolidated Collections, or has already met a walkthrough (e.g. a charity's pickup check).
  const hasSeenGuide = useGuideStore((state) => state.seen.length > 0);
  const showGuideToggle = canManageCollections || hasCollectionAccess || siteIdsWithOpenCollections.length > 0 || hasSeenGuide;

  const isRestaurant = selectedRole === 'restaurant_single' || selectedRole === 'restaurant_multi';
  const isRestaurantMulti = selectedRole === 'restaurant_multi';
  const isCharity = selectedRole === 'charity_single' || selectedRole === 'charity_multi';
  const isFarmerConsumer = selectedRole === 'farmer';
  const isFarmBusiness = selectedRole === 'farm_business';
  const isCollector = isCharity || isFarmerConsumer;
  // Farmer signup never collects registration number — hide it on profile.
  const supportsRegistrationNumber = isRestaurant || isCharity;
  // Multi head-office profile is organisation-scoped (same fields as single), not a site.
  const usesSiteAddress = selectedRole === 'restaurant_single' || isFarmBusiness;

  const [formData, setFormData] = useState(() =>
    buildProfileForm(authUser, {
      preferOrganisation: selectedRole === 'restaurant_multi' || selectedRole === 'charity_multi',
    }),
  );

  useEffect(() => {
    setFormData(
      buildProfileForm(authUser, {
        preferOrganisation: selectedRole === 'restaurant_multi' || selectedRole === 'charity_multi',
      }),
    );
  }, [authUser, selectedRole]);

  const updateField = (key: string, value: string) => {
    setFormData((prev: any) => ({
      ...prev,
      [key]: value,
    }));
  };

  const applySelectedLocation = ({ latitude, longitude, address }: SelectedLocation) => {
    setFormData((prev: any) => ({
      ...prev,
      address,
      latitude,
      longitude,
    }));
  };

  const handleUseGpsLocation = async () => {
    if (gpsLoading) return;
    setGpsLoading(true);
    try {
      const location = await fetchCurrentLocation();
      if (!location) return;
      applySelectedLocation(location);
    } finally {
      setGpsLoading(false);
    }
  };

  const handleUpdateContact = async () => {
    if (submitting) return;
    await withLock(async () => {
      try {
        await authService.updateProfile({ phoneNumber: formData.mobile.trim() });
        await refreshProfile();
        showSuccessAlert('Contact updated');
      } catch (err) {
        showErrorAlert(err, 'Could not update contact', 'Failed to update contact');
      }
    });
  };

  const handleUpdateBusiness = async () => {
    if (submitting) return;
    await withLock(async () => {
      try {
        const orgId = authUser?.profile?.organisation?.id;
        const siteId = authUser?.profile?.sites?.[0]?.id;
        const trimmedAddress = formData.address.trim();
        const latitude = formData.latitude != null ? Number(formData.latitude) : null;
        const longitude = formData.longitude != null ? Number(formData.longitude) : null;
        const hasCoordinates =
          latitude != null &&
          longitude != null &&
          Number.isFinite(latitude) &&
          Number.isFinite(longitude);

        if (trimmedAddress && !hasCoordinates) {
          showInfoAlert(
            'Please use Search Address or Use My Location so latitude and longitude update with the address.',
            'Update location',
          );
          return;
        }

        if (usesSiteAddress) {
          if (!siteId) {
            showErrorAlert('Site not found', 'Error');
            return;
          }
          await sitesService.updateSite(siteId, {
            address: trimmedAddress,
            ...(hasCoordinates ? { latitude: latitude!, longitude: longitude! } : {}),
          });
        } else if (isCharity || isFarmerConsumer) {
          if (!siteId) {
            showErrorAlert('Location not found', 'Error');
            return;
          }
          await updateLocation(siteId, {
            address: trimmedAddress,
            ...(hasCoordinates ? { latitude: latitude!, longitude: longitude! } : {}),
          });
        }

        // Keep organisation coordinates in sync — discovery / map flows use these.
        if (orgId && hasCoordinates) {
          await organizationService.updateCoordinates(orgId, {
            latitude: latitude!,
            longitude: longitude!,
          });
        }

        if (
          orgId &&
          ((supportsRegistrationNumber && formData.registration.trim()) ||
            (isRestaurant && formData.venueType.trim()) ||
            (isRestaurantMulti && trimmedAddress))
        ) {
          const form = new FormData();
          if (supportsRegistrationNumber && formData.registration.trim()) {
            form.append('registrationNumber', formData.registration.trim());
          }
          if (isRestaurant && formData.venueType.trim()) {
            form.append('venueType', formData.venueType.trim());
          }
          if (isRestaurantMulti && trimmedAddress) {
            form.append('businessAddress', trimmedAddress);
          }
          await organizationService.updateOrganisation(orgId, form);
        }

        await refreshProfile();
        showSuccessAlert('Details updated');
      } catch (err) {
        showErrorAlert(err, 'Could not update details', 'Failed to update');
      }
    });
  };

  const handleUpdateRadius = async () => {
    if (submitting) return;
    const radius = Number(formData.radius);

    if (!formData.radius.trim() || !Number.isFinite(radius) || radius <= 0) {
      showInfoAlert(
        `Please enter a pickup radius between 1 and ${DEFAULT_PICKUP_RADIUS_KM} km.`,
        'Pickup radius',
      );
      return;
    }

    if (radius > DEFAULT_PICKUP_RADIUS_KM) {
      showInfoAlert(
        `Please add a range up to ${DEFAULT_PICKUP_RADIUS_KM} km from your location.`,
        'Pickup radius',
      );
      return;
    }

    await withLock(async () => {
      try {
        const siteId = authUser?.profile?.sites?.[0]?.id;
        if (!siteId) {
          showErrorAlert('Location not found', 'Error');
          return;
        }

        await updateLocation(siteId, { radiusKm: radius });
        await refreshProfile();
        showSuccessAlert('Pickup radius updated');
      } catch (err) {
        showErrorAlert(err, 'Could not update pickup radius', 'Failed to update pickup radius');
      }
    });
  };

  const handleUpdateExtra = async () => {
    if (submitting) return;
    await withLock(async () => {
      try {
        const orgId = authUser?.profile?.organisation?.id;
        if (!orgId) {
          showErrorAlert('Organisation not found', 'Error');
          return;
        }

        const hasNewLogo = isLocalImageUri(logo);
        const currentBrandName = (authUser?.profile?.organisation?.brandName || '').trim();
        const brandingValue = formData.branding.trim();
        const hasBrandingChange = brandingValue !== currentBrandName;

        if (!hasBrandingChange && !hasNewLogo) {
          showInfoAlert('Update branding or choose a logo first.', 'Nothing to save');
          return;
        }

        const form = new FormData();
        if (hasBrandingChange) {
          form.append('brandName', brandingValue);
        }

        if (hasNewLogo && logo) {
          form.append('logo', {
            uri: logo,
            name: 'logo.jpg',
            type: 'image/jpeg',
          } as any);
        }

        const res = await organizationService.updateOrganisation(orgId, form);
        const updatedOrg = (res as any)?.data?.organisation;
        const nextLogoUrl =
          (typeof updatedOrg?.logoUrl === 'string' && updatedOrg.logoUrl) ||
          null;

        // Patch auth immediately so home/impact headers update without waiting.
        const currentAuth = useAuthStore.getState().authUser;
        if (currentAuth?.profile?.organisation) {
          useAuthStore.getState().setAuthUser({
            ...currentAuth,
            profile: {
              ...currentAuth.profile,
              organisation: {
                ...currentAuth.profile.organisation,
                ...(hasBrandingChange ? { brandName: brandingValue } : {}),
                ...(nextLogoUrl ? { logoUrl: nextLogoUrl } : {}),
              },
            },
          });
        }

        if (nextLogoUrl) {
          setLogo(nextLogoUrl);
        }

        await refreshProfile();
        showSuccessAlert('Branding updated');
      } catch (err) {
        showErrorAlert(err, 'Could not update branding', 'Failed to update branding');
      }
    });
  };

  const [loggingOut, setLoggingOut] = useState(false);

  const runLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
    } catch {
      showErrorAlert('Please try again.', 'Logout failed');
      setLoggingOut(false);
    }
  };

  const handleLogout = () => {
    void runLogout();
  };

  const handleDeleteAccount = () => {
    showConfirmAlert({
      title: 'Delete Account',
      message: 'Are you sure you want to delete your account?',
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      destructive: true,
      onConfirm: () => void runLogout(),
    });
  };

  const toggle = (key: string) => {
    setOpenSection(openSection === key ? null : key);
  };

  const openLink = (url: string) => {
    Linking.openURL(url);
  };

  const showManageAccess =
    isRestaurant || isCharity || (isFarmerConsumer && !!selectedSiteId);

  // DYNAMIC SECTIONS
  const sections = [
    {
      key: 'personal',
      title: 'Personal details',
      fields: [
        { label: 'First Name', value: formData.firstName, editable: false },
        { label: 'Last Name', value: formData.lastName, editable: false },
        { label: 'Email', value: currentProfile.email || '', editable: false },
        { label: 'Mobile', value: formatPhoneForDisplay(currentProfile.phone) || currentProfile.phone, editable: true },
        { label: 'Password', value: '********', editable: true },
      ],
    },
    {
      key: 'notifications',
      title: 'Notifications',
      fields: [],
    },
    {
      key: 'business',
      title: isCharity ? 'Charity details' : isFarmerConsumer ? 'Farm details' : 'Business details',
      fields: isCollector
        ? [
            { label: 'Name', value: currentProfile.organization, editable: false },
            { label: 'Address', value: currentProfile.address, editable: true },
            ...(isCharity
              ? [{ label: 'Registration No.', value: formData.registration, editable: true }]
              : []),
          ]
        : [
            { label: 'Name', value: currentProfile.organization, editable: false },
            { label: 'Address', value: currentProfile.address, editable: true },
            ...(!isFarmBusiness
              ? [{ label: 'Registration No.', value: formData.registration, editable: true }]
              : []),
            { label: 'Venue Type', value: formData.venueType || '—', editable: true },
          ],
    },
    {
      key: 'extra',
      title: 'Branding & logo',
      fields: [
        { label: 'Branding', value: formData.branding || '—', editable: true },
        { label: 'Logo', value: 'Upload Logo', editable: true, isUpload: true },
      ],
    },
    ...(isCollector
      ? [
        {
          key: 'pickup',
          title: 'Pickup preferences',
          fields: [
            {
              label: 'Radius (km)',
              value: formData.radius,
              editable: true,
            },
          ],
        },
      ]
      : []),
  ];

  return (
    <Screen backgroundColor={palette.creme} transparentTop>
      <StatusBar style="light" translucent backgroundColor="transparent" />
      <LocationSetupModal
        visible={locationModalVisible}
        onClose={() => setLocationModalVisible(false)}
        initialLocation={
          formData.latitude != null && formData.longitude != null
            ? {
                latitude: Number(formData.latitude),
                longitude: Number(formData.longitude),
                address: formData.address,
              }
            : null
        }
        onConfirm={async (location) => {
          applySelectedLocation(location);
          setLocationModalVisible(false);
        }}
        searchPlaceholder={
          isCharity
            ? 'Search charity address...'
            : isFarmerConsumer || isFarmBusiness
              ? 'Search farm address...'
              : 'Search business address...'
        }
      />

      <ScrollView
        contentContainerStyle={[styles.container, isTablet && { alignItems: 'stretch' }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[palette.primary]}
            tintColor={palette.primary}
          />
        }
      >
        <View
          style={[
            styles.header,
            isTablet && { height: TABLET_HEADER_H, width: r.width, alignSelf: 'center' },
          ]}
        >
          <Image
            source={require('../../../assets/placeholder/modal-head-backgrounda.png')}
            style={styles.headerBg}
            resizeMode="cover"
          />

          <View
            style={[
              styles.headerContent,
              isTablet && { marginTop: TABLET_HEADER_CONTENT_MT },
            ]}
          >
            {canGoBack ? (
              <Pressable
                onPress={() => navigation.goBack()}
                style={styles.backBtn}
                hitSlop={8}
              >
                <Ionicons name="arrow-back" size={22} color="white" />
              </Pressable>
            ) : null}

            <View style={styles.headerTextBlock}>
              <AppText variant="heading" style={styles.white} numberOfLines={2}>
                {currentProfile.name}
              </AppText>

              <AppText variant="caption" style={styles.white} numberOfLines={1}>
                {sinceDate ? `Saveful for Business since ${sinceDate}` : 'Saveful for Business'}
              </AppText>
            </View>

            <View style={styles.profileCircleWrap}>
              <View style={styles.profileCircle}>
                {logo ? (
                  <Image source={{ uri: logo }} style={styles.profileImage} resizeMode="cover" />
                ) : (
                  <AppText variant="bodyBold" style={styles.profileInitial}>
                    {currentProfile.name?.trim()?.[0]?.toUpperCase() || 'S'}
                  </AppText>
                )}
              </View>
            </View>
          </View>
        </View>

        <View style={[styles.scroll, isTablet && { paddingTop: TABLET_SCROLL_PAD_TOP }, contentColumn]}>

          <Card style={styles.card}>
            <AppText variant="body" style={{ textAlign: 'center' }}>Need a hand?</AppText>

            <View style={styles.centerDivider} />

            <AppText variant="bodySmall">
              We're here to help! If you need a hand with anything in the app, or have any questions feel free to reach out and we'll help out.
            </AppText>

            <Pressable
              style={styles.supportBtn}
              onPress={() => openLink('https://www.saveful.com/contact')}
            >
              <AppText variant='label'>Contact Support </AppText>
            </Pressable>
          </Card>

          {/* DYNAMIC ACCORDIONS */}
          {sections.map((section) => (
            <View key={section.key}>
              <Pressable
                style={styles.accordionHeader}
                onPress={() => toggle(section.key)}
              >
                <AppText variant='label'>{section.title}</AppText>
                <Ionicons
                  name={openSection === section.key ? 'remove' : 'add'}
                  size={18}
                />
              </Pressable>

              {openSection === section.key && (
                <Card style={styles.accordionContent}>

                  {section.key === 'personal' && (
                    <>
                      <InputField label="First Name" value={formData.firstName} editable={false} />
                      <InputField label="Last Name" value={formData.lastName} editable={false} />
                      <InputField
                        label="Email"
                        value={formData.email}
                        editable={false}
                      />
                      <InputField
                        label="Mobile number (optional)"
                        value={formData.mobile}
                        editable={true}
                        onChangeText={(v) => updateField('mobile', v)}
                      />
                      <View style={{ marginTop: spacing.sm }}>
                        <AppText variant="bodyBold">Password</AppText>
                        <Pressable
                          style={styles.passwordLink}
                          onPress={() => navigation.navigate('ForgotPassword')}
                        >
                          <AppText variant="body" style={styles.linkText}>
                            Change Password
                          </AppText>
                          <Ionicons name="chevron-forward" size={16} color={palette.primary} />
                        </Pressable>
                      </View>
                    </>
                  )}

                  {section.key === 'notifications' && <NotificationPermissionSettings />}

                  {section.key === 'business' && (
                    <>
                      <InputField
                        label="Name"
                        value={formData.businessName}
                        editable={false}
                      />

                      <View style={styles.locationSection}>
                        <AppText variant="bodyBold">Address / Location</AppText>
                        <AppText variant="bodySmall" style={styles.locationHint}>
                          Update address with map search so latitude and longitude stay accurate for pickups.
                        </AppText>

                        <View style={styles.locationPickerRow}>
                          <Pressable
                            style={[styles.locationPickerBtn, gpsLoading && styles.locationPickerBtnDisabled]}
                            onPress={handleUseGpsLocation}
                            disabled={gpsLoading}
                          >
                            {gpsLoading ? (
                              <ActivityIndicator size="small" color={palette.kale} />
                            ) : (
                              <Ionicons name="locate" size={normalize(14)} color={palette.kale} />
                            )}
                            <AppText style={styles.locationPickerBtnText}>
                              {gpsLoading ? 'Getting location...' : 'Use My Location'}
                            </AppText>
                          </Pressable>

                          <Pressable
                            style={[styles.locationPickerBtn, styles.locationPickerBtnSearch]}
                            onPress={() => setLocationModalVisible(true)}
                          >
                            <Ionicons name="search" size={normalize(14)} color={palette.white} />
                            <AppText style={[styles.locationPickerBtnText, styles.locationPickerBtnTextWhite]}>
                              Search Address
                            </AppText>
                          </Pressable>
                        </View>

                        {!!formData.address && (
                          <View style={styles.selectedAddressBox}>
                            <Ionicons name="checkmark-circle" size={normalize(16)} color={palette.middlegreen} />
                            <AppText style={styles.selectedAddressText} numberOfLines={3}>
                              {formData.address}
                            </AppText>
                          </View>
                        )}

                        {formData.latitude != null && formData.longitude != null ? (
                          <AppText variant="caption" style={styles.coordsHint}>
                            Lat {Number(formData.latitude).toFixed(5)}, Lng {Number(formData.longitude).toFixed(5)}
                          </AppText>
                        ) : null}
                      </View>

                      {supportsRegistrationNumber ? (
                        <InputField
                          label="Registration No."
                          value={formData.registration}
                          editable={true}
                          onChangeText={(v) => updateField('registration', v)}
                        />
                      ) : null}

                      {!isCollector && (
                        <>
                          <AppText variant="bodyBold">Venue Type</AppText>

                          <View style={[styles.dropdown,]} >
                            <Picker
                              enabled={true}
                              selectedValue={formData.venueType}
                              onValueChange={(value) =>
                                updateField('venueType', value)
                              }
                            >
                              <Picker.Item label="Select venue type" value="" />
                              <Picker.Item label="Cafe/Restaurant" value="CAFE_RESTAURANT" />
                              <Picker.Item label="Bakery" value="BAKERY" />
                              <Picker.Item label="Grocery Store" value="GROCERY_STORE" />
                              <Picker.Item label="Food Truck" value="FOOD_TRUCK" />
                              <Picker.Item label="Caterers" value="CATERING_SERVICE" />
                              <Picker.Item label="Hotel" value="HOTEL" />
                              <Picker.Item label="Wedding Venue" value="WEDDING_VENUE" />
                              <Picker.Item label="Cloud Kitchen" value="CLOUD_KITCHEN" />
                              <Picker.Item label="Other" value="OTHER" />
                            </Picker>
                          </View>
                        </>
                      )}
                    </>
                  )}

                  {section.key === 'extra' && (
                    <>
                      <InputField
                        label="Branding"
                        value={formData.branding}
                        editable={true}
                        onChangeText={(v) => updateField('branding', v)}
                      />

                      <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>
                        <AppText variant="bodyBold">Logo</AppText>
                        <AppText variant="bodySmall" style={{ color: palette.textMuted }}>
                          Centre your subject — the logo displays as a circle in the app
                        </AppText>

                        {!logo ? (
                          <Pressable style={styles.uploadBox} onPress={pickImage}>
                            <AppText variant="bodySmall">Select from gallery</AppText>
                          </Pressable>
                        ) : (
                          <View style={styles.logoActions}>
                            <Pressable style={styles.logoPreviewWrap} onPress={editLogo}>
                              <Image
                                source={{ uri: logo }}
                                style={styles.logoPreviewImg}
                                resizeMode="cover"
                              />
                              <View style={styles.editBadge}>
                                <AppText variant="bodyBold" style={styles.editBadgeText}>Edit</AppText>
                              </View>
                            </Pressable>

                            <View style={styles.logoButtons}>
                              <Pressable style={styles.logoActionBtn} onPress={editLogo}>
                                <AppText variant="bodyBold">Crop / Zoom</AppText>
                              </Pressable>
                              <Pressable style={styles.logoActionBtn} onPress={removeLogo}>
                                <AppText variant="bodyBold">Remove</AppText>
                              </Pressable>
                              <Pressable style={[styles.logoActionBtn, styles.logoActionBtnPrimary]} onPress={pickImage}>
                                <AppText variant="bodyBold" style={{ color: palette.white }}>Replace</AppText>
                              </Pressable>
                            </View>
                          </View>
                        )}
                      </View>
                    </>
                  )}

                  {section.key === 'pickup' && (
                    <>
                      <InputField
                        label="Radius (km)"
                        keyboardType="number-pad"
                        value={formData.radius}
                        onChangeText={(value: string) =>
                          updateField('radius', value.replace(/\D/g, '').slice(0, 3))
                        }
                      />
                      {Number(formData.radius) > DEFAULT_PICKUP_RADIUS_KM ? (
                        <AppText variant="bodySmall" color={palette.validation}>
                          Please add a range up to {DEFAULT_PICKUP_RADIUS_KM} km from your location.
                        </AppText>
                      ) : (
                        <AppText variant="bodySmall" style={{ color: palette.textMuted }}>
                          Choose a pickup range up to {DEFAULT_PICKUP_RADIUS_KM} km from your
                          location.
                        </AppText>
                      )}
                    </>
                  )}

                  {/* SAVE BUTTON */}
                  {section.key === 'personal' ||
                  section.key === 'business' ||
                  section.key === 'extra' ||
                  section.key === 'pickup' ? (
                    <Pressable
                      style={[styles.saveBtn, submitting && { opacity: 0.65 }]}
                      disabled={submitting}
                      onPress={() => {
                        if (section.key === 'personal') {
                          handleUpdateContact();
                        }

                        if (section.key === 'business') {
                          handleUpdateBusiness();
                        }

                        if (section.key === 'extra') {
                          handleUpdateExtra();
                        }

                        if (section.key === 'pickup') {
                          handleUpdateRadius();
                        }
                      }}
                    >
                      <AppText
                        variant="bodyBold"
                        style={{ color: 'white' }}
                      >
                        {submitting ? 'Saving...' : 'Save Changes'}
                      </AppText>
                    </Pressable>
                  ) : null}

                </Card>
              )}
            </View>
          ))}

          {/* Plans / Manage billing — in-app checkout hidden; plans are on the website.
          {canAccessSubscription(selectedRole) && (
            <Pressable
              style={styles.linkRow}
              onPress={() => {
                const route = getSubscriptionRoute(selectedRole);
                if (route) navigation.navigate(route);
              }}
            >
              <AppText variant='body'>Plans</AppText>
              <Ionicons name="chevron-forward" size={18} />
            </Pressable>
          )}

          {canAccessSubscription(selectedRole) &&
            String(authUser?.orgRole ?? '').toUpperCase() === 'SUPER_ADMIN' && (
            <Pressable
              style={styles.linkRow}
              onPress={() => {
                void (async () => {
                  try {
                    const url = await useSubscriptionStore.getState().openPortal();
                    await runPortalSession(url);
                  } catch (error) {
                    const route = getSubscriptionRoute(selectedRole);
                    if (isNoBillingAccountError(error) && route) {
                      navigation.navigate(route);
                      return;
                    }
                    showErrorAlert(
                      error,
                      'Billing',
                      getBillingErrorMessage(
                        error,
                        'We could not open the billing portal. Please try again.',
                      ),
                    );
                  }
                })();
              }}
            >
              <AppText variant="label">Manage billing</AppText>
              <Ionicons name="chevron-forward" size={18} />
            </Pressable>
          )}
          */}

          {(isRestaurant || isCharity) && (
            <Pressable
              style={styles.linkRow}
              onPress={() =>
                navigation.navigate(isCharity ? 'CharityConnections' : 'Connections')
              }
            >
              <AppText variant="label">Connections</AppText>
              <Ionicons name="people-circle-outline" size={18} />
            </Pressable>
          )}

          {isRestaurantMulti ? (
            <Pressable
              style={styles.linkRow}
              onPress={() => navigation.navigate('CreateSite', { mode: 'site' })}
            >
              <AppText variant="label">Add site</AppText>
              <Ionicons name="add-circle-outline" size={18} />
            </Pressable>
          ) : null}

          {showManageAccess && (
            <Pressable
              style={styles.linkRow}
              onPress={() =>
                navigation.navigate(
                  isCharity
                    ? 'CharityManageAccess'
                    : isFarmerConsumer
                      ? 'FarmerManageAccess'
                      : 'ManageAccess',
                  {
                    locationId:
                      selectedSiteId != null && Number(selectedSiteId) > 0
                        ? Number(selectedSiteId)
                        : undefined,
                    orgType: isCharity ? 'charity' : isFarmerConsumer ? 'farmer' : 'restaurant',
                  }
                )
              }
            >
              <AppText variant="label">Manage access</AppText>

              <Ionicons
                name="people-outline"
                size={18}
              />
            </Pressable>
          )}

          {/* Canva CM1: one-time setup lives directly under Manage Access. */}
          {canManageCollections ? (
            <Pressable
              style={styles.linkRow}
              onPress={() => navigation.navigate('ConsolidatedGroups')}
            >
              {/* Text takes the remaining width so the icon stays in the same column as the rows above. */}
              <AppText variant="label" style={styles.linkRowLabel}>Consolidated collection groups</AppText>
              <Ionicons name="git-merge-outline" size={18} style={styles.linkRowIcon} />
            </Pressable>
          ) : null}

          {showGuideToggle ? <GuideToggleRow style={styles.linkRow} /> : null}

          {isRestaurant ? (
            <Pressable style={styles.linkRow} onPress={() => useWhatsNewStore.getState().open()}>
              <AppText variant="label" style={styles.linkRowLabel}>What's new</AppText>
              <Ionicons name="sparkles-outline" size={18} style={styles.linkRowIcon} />
            </Pressable>
          ) : null}

          {[
            { label: 'Privacy policy', url: 'https://www.saveful.com/privacy-policy' },
            { label: 'Terms of service', url: 'https://www.saveful.com/saveful-for-business-terms-conditions' },
            { label: 'FAQ', url: 'https://www.saveful.com/faq#saveful-for-business-faq' },
          ].map((item, index) => (
            <Pressable
              key={index}
              style={styles.linkRow}
              onPress={() => openLink(item.url)}
            >
              <AppText variant='label'>{item.label}</AppText>
              <Ionicons name="open-outline" size={18} />
            </Pressable>
          ))}

          {/* ACTIONS */}
          <Pressable
            style={[styles.actionBtn, loggingOut && styles.actionBtnDisabled]}
            onPress={handleLogout}
            disabled={loggingOut}
          >
            <AppText variant='label'>{loggingOut ? 'Logging out...' : 'Log out'}</AppText>
          </Pressable>

          <Pressable
            style={[styles.actionBtn, loggingOut && styles.actionBtnDisabled]}
            onPress={handleDeleteAccount}
            disabled={loggingOut}
          >
            <AppText variant='label'>Delete my account</AppText>
          </Pressable>

          <AppText variant='caption' style={styles.versionText}>
            {APP_VERSION_LABEL}
          </AppText>
        </View>
      </ScrollView>
    </Screen>
  );
}

/**
 * The app's version from app.config.js (`version`), which ships with the code and
 * updates: always the real release, even in a build made from an older native
 * project. The binary's own version is only a fallback. The build number is not
 * shown.
 */
const APP_VERSION = Constants.expoConfig?.version ?? Application.nativeApplicationVersion ?? '';
const APP_VERSION_LABEL = APP_VERSION
  ? `Version ${APP_VERSION}`
  : '';

const styles = StyleSheet.create({
  container: {
    padding: spacing.xl,
  },
  versionText: {
    textAlign: 'center',
    color: palette.stone,
    textTransform: 'none',
    marginTop: spacing.sm,
  },

  header: {
    height: hp(25),
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },

  headerBg: {
    width: '100%',
    height: '100%',
  },

  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    marginTop: -(hp(25) - spacing.xl),
    zIndex: 1,
    gap: spacing.sm,
  },

  backBtn: {
    marginRight: spacing.xs,
  },

  headerTextBlock: {
    flex: 1,
    minWidth: 0,
  },

  scroll: {
    paddingTop: hp(10),
    paddingBottom: spacing.xl,
  },

  card: {
    padding: spacing.md,
    marginBottom: spacing.lg,
    borderRadius: normalize(8),
    backgroundColor: palette.creme,
    elevation: 4,
  },

  locationSection: {
    gap: hp(0.8),
    marginBottom: hp(0.5),
  },

  locationHint: {
    color: palette.textMuted,
    textTransform: 'none',
  },

  locationPickerRow: {
    flexDirection: 'row',
    gap: wp(2),
  },

  locationPickerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: wp(1.2),
    borderWidth: 1,
    borderColor: palette.kale,
    backgroundColor: palette.white,
    borderRadius: normalize(10),
    paddingVertical: hp(1.1),
    paddingHorizontal: wp(2),
  },

  locationPickerBtnSearch: {
    backgroundColor: palette.kale,
    borderColor: palette.kale,
  },

  locationPickerBtnDisabled: {
    opacity: 0.7,
  },

  locationPickerBtnText: {
    color: palette.kale,
    fontSize: normalize(12),
    fontWeight: '700',
    textTransform: 'none',
  },

  locationPickerBtnTextWhite: {
    color: palette.white,
  },

  selectedAddressBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: wp(2),
    backgroundColor: '#EEF7F1',
    borderRadius: normalize(10),
    paddingHorizontal: wp(3),
    paddingVertical: hp(1),
  },

  selectedAddressText: {
    flex: 1,
    color: palette.black,
    fontSize: normalize(13),
    lineHeight: normalize(18),
    textTransform: 'none',
  },

  coordsHint: {
    color: palette.midgray,
    textTransform: 'none',
  },

  centerDivider: {
    width: '96%',
    height: 1,
    backgroundColor: palette.border,
  },

  white: {
    color: 'white',
  },

  profileCircleWrap: {
    width: 48,
    height: 48,
    flexShrink: 0,
  },

  profileCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#A8E6CF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.85)',
  },

  profileImage: {
    width: '100%',
    height: '100%',
  },

  profileInitial: {
    color: palette.primary,
  },

  supportBtn: {
    borderWidth: 1,
    borderRadius: normalize(12),
    padding: spacing.sm,
    alignItems: 'center',
  },
  logoPreview: {
    width: wp(20),
    height: hp(10),
    borderRadius: normalize(8),
  },

  logoActions: {
    gap: hp(1.2),
  },

  logoPreviewWrap: {
    alignSelf: 'flex-start',
    width: 120,
    height: 120,
    borderRadius: 60,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: palette.border,
    marginTop: hp(1),
  },

  logoPreviewImg: {
    width: '100%',
    height: '100%',
  },

  editBadge: {
    position: 'absolute',
    right: -wp(2),
    bottom: -hp(0.6),
    backgroundColor: palette.primary,
    paddingHorizontal: wp(2.2),
    paddingVertical: hp(0.4),
    borderRadius: normalize(999),
  },

  editBadgeText: {
    color: palette.white,
    fontSize: normalize(11),
  },

  logoButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: wp(2),
  },

  logoActionBtn: {
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: normalize(12),
    paddingHorizontal: wp(3),
    paddingVertical: hp(0.8),
  },

  logoActionBtnPrimary: {
    backgroundColor: palette.middlegreen,
    borderWidth: 0,
  },

  accordionHeader: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 0.5,
    borderColor: palette.white,
  },

  accordionContent: {
    marginHorizontal: spacing.xs,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    backgroundColor: palette.white,
    borderRadius: normalize(10),
  },

  uploadBox: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#ccc',
    borderRadius: normalize(12),
    padding: spacing.md,
    alignItems: 'center',
  },

  linkRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 0.5,
    borderColor: palette.white,
  },
  linkRowLabel: { flex: 1, marginRight: spacing.md },
  linkRowIcon: { alignSelf: 'center' },

  passwordLink: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderColor: palette.border,
  },

  linkText: {
    color: palette.primary,
  },

  actionBtn: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: normalize(6),
    borderWidth: 1,
    alignItems: 'center',
  },

  actionBtnDisabled: {
    opacity: 0.6,
  },
  passwordWrapper: {
    position: 'relative',
  },

  saveBtn: {
    backgroundColor: palette.primary,
    padding: spacing.md,
    borderRadius: normalize(12),
    alignItems: 'center',
    marginTop: spacing.xs,
  },

  editableInput: {
    backgroundColor: '#F0FFF4',
    borderColor: palette.middlegreen,
  },

  readOnlyInput: {
    backgroundColor: '#F4F4F5',
    borderColor: '#D4D4D8',
    opacity: 0.9,
  },

  dropdown: {
    borderWidth: 1,
    borderRadius: normalize(12),
    overflow: 'hidden',
  },
});