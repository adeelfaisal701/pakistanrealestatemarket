# Verification rollout

Run the existing schema index migration against a dedicated test database first. Verify the unique index on the verification kind and subject ID before enabling submissions. This index prevents concurrent requests for the same account or agency from creating separate records. The migration also adds queue indexes. Production index changes require explicit approval.

The verification collection holds a request per subject and its submission and review history. Existing agent account verification and permission checks continue to use the original user fields. Public agent badges can also reflect an approved documentary request. Agency badges reflect an approved request whose reviewed identity still matches the current agency name, office address, city and contact fields. No account or agency backfill is required.

The agency directory currently links agents by agency name. An admin must designate a complete, active agent through the verification dashboard before the agency can submit. That designation is bound to the agency record and the applicant account. Changing the designation is supported until the first submission. Any later transfer or re-verification needs an explicitly designed and approved workflow.

A submission uses one JPEG, PNG or WebP image of up to 4 MB and a brief explanation. Images use the existing private image storage with a separate verification subdirectory. Before rollout, confirm that this directory uses private, persistent storage available to each serving replica, with appropriate access and backup controls. Do not route it through a public static mount. Validate upload, authorized download, cross-account rejection, disjoint private storage, rejection, resubmission and badge visibility in the dedicated environment.

No production data or indexes were modified by this implementation.
