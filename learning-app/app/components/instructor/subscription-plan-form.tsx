"use client";

import { useActionState, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { useLanguage } from "@/app/components/language-provider";
import { workbenchCopy } from "@/app/lib/instructor/workbench";
import { ActionSubmitButton } from "@/app/components/action-submit-button";
import type { InstructorSubscriptionPlanCourse } from "@/app/lib/instructor/subscription-plans";
import { createOwnLiveSubscriptionPlan, createOwnSubscriptionPlan, type SubscriptionPlanActionState } from "@/app/dashboard/instructor/subscriptions/actions";
import styles from "./subscription-plans.module.css";

const initialState: SubscriptionPlanActionState = { status: "idle", message: "", planId: null };
const liveRequestStorageKey = "growvelt:learning:live-subscription-plan-request:v1";

export function SubscriptionPlanForm({ courses, canCreateLivePlans = false }: { courses: InstructorSubscriptionPlanCourse[]; canCreateLivePlans?: boolean }) {
  const [state, formAction] = useActionState(createOwnSubscriptionPlan, initialState);
  const [liveState, liveFormAction, isLivePending] = useActionState(createOwnLiveSubscriptionPlan, initialState);
  const { locale } = useLanguage();
  const ui = workbenchCopy[locale];
  const [courseSearch, setCourseSearch] = useState("");
  const matchesSearch = (title: string) => title.toLocaleLowerCase(locale).includes(courseSearch.trim().toLocaleLowerCase(locale));
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [selectionMessage, setSelectionMessage] = useState("");
  const [coursePickerOpen, setCoursePickerOpen] = useState(false);
  const [liveRequestId, setLiveRequestId] = useState("");
  const [planName, setPlanName] = useState("");
  const [monthlyPrice, setMonthlyPrice] = useState("");
  const [planDescription, setPlanDescription] = useState("");
  const [sessionReady, setSessionReady] = useState(false);
  const coursePickerId = useId();
  const courseMenuId = `${coursePickerId}-menu`;
  const courseSearchId = `${coursePickerId}-search`;
  const coursePickerRef = useRef<HTMLDivElement>(null);
  const courseSearchRef = useRef<HTMLInputElement>(null);
  const selectedCourses = courses.filter((course) => selectedIds.includes(course.course_id));
  const selectedOrganizationOnlyCourse = selectedCourses.some((course) => course.company_test_mode_only);

  useEffect(() => {
    if (!coursePickerOpen) return;
    const handleOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !coursePickerRef.current?.contains(event.target)) {
        setCoursePickerOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCoursePickerOpen(false);
    };
    document.addEventListener("pointerdown", handleOutsidePointer);
    document.addEventListener("keydown", handleKeyDown);
    requestAnimationFrame(() => courseSearchRef.current?.focus());
    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointer);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [coursePickerOpen]);

  useEffect(() => {
    if (!canCreateLivePlans) {
      // Client-only id is initialized after hydration so it cannot mismatch the server render.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLiveRequestId(crypto.randomUUID());
      setSessionReady(true);
      return;
    }
    try {
      const saved = sessionStorage.getItem(liveRequestStorageKey);
      const parsed = saved ? JSON.parse(saved) as {
        requestId?: unknown; name?: unknown; price?: unknown; description?: unknown; courseIds?: unknown;
      } : null;
      if (typeof parsed?.requestId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(parsed.requestId)) {
        setLiveRequestId(parsed.requestId);
        if (typeof parsed.name === "string") setPlanName(parsed.name.slice(0, 100));
        if (typeof parsed.price === "string") setMonthlyPrice(parsed.price.slice(0, 12));
        if (typeof parsed.description === "string") setPlanDescription(parsed.description.slice(0, 1000));
        if (Array.isArray(parsed.courseIds)) {
          setSelectedIds(parsed.courseIds.filter((id): id is number => typeof id === "number" && Number.isSafeInteger(id) && courses.some((course) => course.course_id === id)).slice(0, 50));
        }
      } else {
        setLiveRequestId(crypto.randomUUID());
      }
    } catch {
      setLiveRequestId(crypto.randomUUID());
    }
    setSessionReady(true);
  }, [canCreateLivePlans, courses]);

  useEffect(() => {
    if (liveState.status === "success" && liveState.planId) {
      const nextRequestId = crypto.randomUUID();
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLiveRequestId(nextRequestId);
    }
  }, [liveState.planId, liveState.status]);

  useEffect(() => {
    if (!canCreateLivePlans || !sessionReady || !liveRequestId) return;
    try {
      sessionStorage.setItem(liveRequestStorageKey, JSON.stringify({
        requestId: liveRequestId, name: planName, price: monthlyPrice,
        description: planDescription, courseIds: selectedIds,
      }));
    } catch { /* session persistence is a safety enhancement, not a blocker */ }
  }, [canCreateLivePlans, liveRequestId, monthlyPrice, planDescription, planName, selectedIds, sessionReady]);

  function changeCourseSelection(courseId: number, checked: boolean) {
    const nextIds = checked ? [...selectedIds, courseId] : selectedIds.filter((id) => id !== courseId);
    const selectedCourses = nextIds.map((id) => courses.find((course) => course.course_id === id)).filter(Boolean);
    const termVersions = new Set(selectedCourses.map((course) => course?.commercial_terms_version));
    if (termVersions.size > 1) {
      setSelectionMessage("Courses with different commercial terms need separate plans.");
      return;
    }
    const courseTypes = new Set(selectedCourses.map((course) => course?.company_test_mode_only));
    if (courseTypes.size > 1) {
      setSelectionMessage("Keep organization-only courses in a separate private plan preview.");
      return;
    }
    setSelectionMessage("");
    setSelectedIds(nextIds);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (selectedIds.length === 0) {
      event.preventDefault();
      setSelectionMessage("Choose at least one course before continuing.");
      setCoursePickerOpen(true);
    }
  }

  return <section className={styles.panel}>
    <header className={styles.panelHeader}>
      <p className="eyebrow">New monthly plan</p>
      <h2>Set up a monthly course plan</h2>
      <p>Enter the plan details and choose eligible courses. You can save a private draft or prepare a Live billing plan. Neither step charges learners.</p>
    </header>
    <form action={formAction} className={styles.form} onSubmit={handleSubmit}>
      <label className="course-field">Plan name <span className="required-mark" aria-hidden="true">*</span><input name="name" minLength={3} maxLength={100} placeholder="For example, Design Essentials" value={planName} onChange={(event) => setPlanName(event.target.value)} required /></label>
      <label className="course-field">Monthly price (NGN) <span className="required-mark" aria-hidden="true">*</span><input name="monthly_price" type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="15000.00" value={monthlyPrice} onChange={(event) => setMonthlyPrice(event.target.value)} required /><span>Saved internally in kobo. One-time course prices and purchases remain unchanged.</span></label>
      <label className={`course-field ${styles.fullWidth}`}>Description (optional)<textarea name="description" rows={3} maxLength={1000} placeholder="Explain what learners get with this monthly plan." value={planDescription} onChange={(event) => setPlanDescription(event.target.value)} /></label>

      <div className={styles.coursePicker} ref={coursePickerRef} role="group" aria-labelledby={`${coursePickerId}-heading`}>
        <div className={styles.coursePickerHeader}>
          <h3 id={`${coursePickerId}-heading`}>Courses included <span className="required-mark" aria-hidden="true">*</span></h3>
          <p>Choose 1–50 published, paid NGN courses with matching commercial terms. Organization-only courses are limited to private preview plans.</p>
        </div>
        {courses.length ? <>
          {selectedIds.map((courseId) => <input key={courseId} type="hidden" name="course_ids" value={courseId} />)}
          <button
            type="button"
            className={styles.courseDropdownTrigger}
            aria-expanded={coursePickerOpen}
            aria-controls={courseMenuId}
            onClick={() => setCoursePickerOpen((open) => !open)}
          >
            <span>{selectedIds.length ? `${selectedIds.length} ${selectedIds.length === 1 ? "course" : "courses"} selected` : "Select courses"}</span>
            <ChevronDown aria-hidden="true" size={19} className={coursePickerOpen ? styles.chevronOpen : undefined} />
          </button>
          {selectedCourses.length > 0 && <div className={styles.selectedPreview} aria-label="Selected courses">
            {selectedCourses.slice(0, 3).map((course) => <span className={styles.selectedCourse} key={course.course_id}>
              <Check aria-hidden="true" size={14} />{course.title}
            </span>)}
            {selectedCourses.length > 3 && <span className={styles.moreSelected}>+{selectedCourses.length - 3} more</span>}
          </div>}
          <div id={courseMenuId} className={styles.courseDropdown} hidden={!coursePickerOpen}>
            <label className={styles.courseSearchLabel} htmlFor={courseSearchId}>{ui.findCourses}</label>
            <div className={styles.courseSearchField}>
              <Search aria-hidden="true" size={18} />
              <input
                ref={courseSearchRef}
                id={courseSearchId}
                type="search"
                value={courseSearch}
                maxLength={120}
                placeholder="Search your eligible courses"
                onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
                onChange={(event) => setCourseSearch(event.target.value)}
              />
            </div>
            <p className={styles.courseResultCount} role="status">{ui.selected}: {selectedIds.length} / 50 · {ui.results}: {courses.filter((course) => matchesSearch(course.title)).length} / {courses.length}</p>
            <div className={styles.courseList}>
              {courses.map((course) => <label className={styles.courseOption} key={course.course_id} hidden={!matchesSearch(course.title)}>
                <input
                  type="checkbox"
                  checked={selectedIds.includes(course.course_id)}
                  disabled={selectedIds.length >= 50 && !selectedIds.includes(course.course_id)}
                  onChange={(event) => changeCourseSelection(course.course_id, event.target.checked)}
                />
                <span><strong>{course.title}</strong><small>{new Intl.NumberFormat("en-NG", { style: "currency", currency: course.currency, minimumFractionDigits: 2 }).format(course.price_amount)}{course.company_test_mode_only ? " · Organization-only" : ""}</small></span>
              </label>)}
            </div>
            {!courses.some((course) => matchesSearch(course.title)) && <p className={styles.emptyCourses}>{ui.noMatch}</p>}
          </div>
          <p className={styles.courseSelectionHint}>{ui.selectionHint}</p>
        </> : <p className={styles.emptyCourses}>No eligible courses yet. Courses must be yours, published, paid, and priced in NGN.</p>}
        {selectedOrganizationOnlyCourse && <p className={styles.selectionNotice} role="status">This selection is for a private preview. Public Live billing requires public courses.</p>}
        {selectionMessage && <p className={styles.selectionNotice} role="status">{selectionMessage}</p>}
      </div>

      <div className={styles.formFooter}>
        <div className={styles.actionChoices}>
          <section className={styles.actionChoice} aria-labelledby={`${coursePickerId}-draft-title`}>
            <h3 id={`${coursePickerId}-draft-title`}>Save for later</h3>
            <p>Keep this plan private while you review its details. No learner is charged and no course access changes.</p>
            <ActionSubmitButton label="Save draft plan" pendingLabel="Saving draft…" />
          </section>
          {canCreateLivePlans && <section className={styles.actionChoice} aria-labelledby={`${coursePickerId}-live-title`}>
            <h3 id={`${coursePickerId}-live-title`}>Prepare a Live billing plan</h3>
            <p>This creates the plan with Paystack. It does not enroll or charge learners. Uncertain results are held for review instead of being retried.</p>
            <input type="hidden" name="live_request_id" value={liveRequestId} />
            <button type="submit" formAction={liveFormAction} className="button" disabled={!sessionReady || !liveRequestId || isLivePending || selectedIds.length === 0 || selectedOrganizationOnlyCourse}>
              {isLivePending ? "Setting up Live plan…" : "Create Live billing plan"}
            </button>
            {selectedOrganizationOnlyCourse && <p className={styles.selectionNotice} role="note">Select public courses to prepare a Live billing plan.</p>}
          </section>}
        </div>
      </div>
      {state.message && <p className={`${styles.feedback} ${state.status === "error" ? styles.error : styles.success}`} role="status">{state.message}</p>}
      {liveState.message && <p className={`${styles.feedback} ${liveState.status === "error" ? styles.error : liveState.status === "success" ? styles.success : styles.notice}`} role="status">{liveState.message}</p>}
    </form>
  </section>;
}
