package pe.edu.unp.lanyan.transition.api;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public final class TransitionDtos {
    private TransitionDtos() { }

    public record ChangeView(UUID id, String code, String title, String description, String reason, String changeType, UUID serviceId,
            String serviceName, UUID ciId, String ciName, UUID releaseId, String releaseCode, String implementationPlan, String rollbackPlan,
            String testPlan, String risk, String impactAssessment, String status, String decisionNote, Instant scheduledStart,
            Instant scheduledEnd, Instant implementedAt, String implementationNote, String reviewNote, String requestedBy,
            String assessedBy, String decidedBy, Instant createdAt) { }

    public record CreateChangeRequest(@NotBlank @Size(max = 160) String title, @NotBlank @Size(max = 4000) String description,
            @NotBlank @Size(max = 1000) String reason, @NotNull @Pattern(regexp = "STANDARD|NORMAL|EMERGENCY") String changeType,
            @NotNull UUID serviceId, UUID ciId, @NotBlank @Size(max = 2000) String implementationPlan,
            @NotBlank @Size(max = 2000) String rollbackPlan, @Size(max = 2000) String testPlan) { }

    /** Evaluación del cambio: riesgo e impacto antes de que el CAB decida. */
    public record AssessChangeRequest(@NotNull @Pattern(regexp = "LOW|MEDIUM|HIGH") String risk,
            @NotBlank @Size(max = 2000) String impactAssessment) { }

    public record DecisionRequest(boolean approved, @Size(max = 1000) String note) { }

    public record ScheduleChangeRequest(@NotNull Instant start, @NotNull Instant end) { }

    public record ImplementChangeRequest(boolean successful, @NotBlank @Size(max = 1000) String note) { }

    /** Revisión posterior a la implementación (PIR). */
    public record ReviewChangeRequest(@NotBlank @Size(max = 2000) String review) { }

    public record ReleaseView(UUID id, String code, String name, String versionLabel, String description, UUID serviceId, String serviceName,
            String status, LocalDate plannedDate, Instant deployedAt, String deployedBy, String rollbackReason, String createdBy,
            List<TestView> tests, List<String> changeCodes) { }

    public record CreateReleaseRequest(@NotBlank @Size(max = 160) String name, @NotBlank @Size(max = 32) String versionLabel,
            @Size(max = 2000) String description, @NotNull UUID serviceId, LocalDate plannedDate, List<UUID> changeIds) { }

    public record TestView(UUID id, String name, String testType, String expectedResult, String result, String observation,
            String executedBy, Instant executedAt) { }

    public record AddTestRequest(@NotBlank @Size(max = 160) String name,
            @NotNull @Pattern(regexp = "FUNCTIONAL|PERFORMANCE|SECURITY|USER_ACCEPTANCE") String testType,
            @Size(max = 500) String expectedResult) { }

    public record TestResultRequest(@NotNull @Pattern(regexp = "PASSED|FAILED") String result, @Size(max = 1000) String observation) { }

    public record RollbackRequest(@NotBlank @Size(max = 1000) String reason) { }

    public record CiView(UUID id, String code, String name, String ciType, String status, UUID serviceId, String serviceName,
            String location, String owner, String serialNumber, LocalDate acquiredOn, BigDecimal cost, String notes, long version,
            List<RelationView> relations, int openChanges) { }

    public record RelationView(UUID ciId, String code, String name, String relation, boolean outgoing) { }

    public record SaveCiRequest(@NotBlank @Size(max = 120) String name,
            @NotNull @Pattern(regexp = "HARDWARE|SOFTWARE|NETWORK|SERVER|DOCUMENT") String ciType,
            @NotNull @Pattern(regexp = "IN_USE|IN_STOCK|MAINTENANCE|RETIRED") String status, UUID serviceId,
            @Size(max = 120) String location, @Size(max = 120) String owner, @Size(max = 80) String serialNumber,
            LocalDate acquiredOn, @DecimalMin("0") BigDecimal cost, @Size(max = 1000) String notes, Long version) { }

    public record RelationRequest(@NotNull UUID childId, @NotNull @Pattern(regexp = "DEPENDS_ON|RUNS_ON|CONNECTS_TO") String relation) { }
}
