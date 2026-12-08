package pe.edu.unp.lanyan.transition.api;

import java.util.List;
import java.util.UUID;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pe.edu.unp.lanyan.transition.api.TransitionDtos.*;
import pe.edu.unp.lanyan.transition.application.CmdbService;
import pe.edu.unp.lanyan.transition.application.TransitionService;

@RestController
@RequestMapping("/api/v1/transition")
public class TransitionController {
    private final TransitionService transition;
    private final CmdbService cmdb;

    public TransitionController(TransitionService transition, CmdbService cmdb) { this.transition = transition; this.cmdb = cmdb; }

    @GetMapping("/changes")
    public List<ChangeView> changes() { return transition.changes(); }

    @GetMapping("/changes/{id}")
    public ChangeView change(@PathVariable UUID id) { return transition.change(id); }

    @PostMapping("/changes")
    public ResponseEntity<ChangeView> register(@Valid @RequestBody CreateChangeRequest body) {
        return ResponseEntity.status(201).body(transition.register(body));
    }

    @PostMapping("/changes/{id}/assess")
    public ChangeView assess(@PathVariable UUID id, @Valid @RequestBody AssessChangeRequest body) { return transition.assess(id, body); }

    @PostMapping("/changes/{id}/decision")
    public ChangeView decide(@PathVariable UUID id, @Valid @RequestBody DecisionRequest body) { return transition.decide(id, body); }

    @PostMapping("/changes/{id}/schedule")
    public ChangeView schedule(@PathVariable UUID id, @Valid @RequestBody ScheduleChangeRequest body) { return transition.schedule(id, body); }

    @PostMapping("/changes/{id}/implement")
    public ChangeView implement(@PathVariable UUID id, @Valid @RequestBody ImplementChangeRequest body) { return transition.implement(id, body); }

    @PostMapping("/changes/{id}/review")
    public ChangeView review(@PathVariable UUID id, @Valid @RequestBody ReviewChangeRequest body) { return transition.review(id, body); }

    @GetMapping("/releases")
    public List<ReleaseView> releases() { return transition.releases(); }

    @PostMapping("/releases")
    public ResponseEntity<ReleaseView> createRelease(@Valid @RequestBody CreateReleaseRequest body) {
        return ResponseEntity.status(201).body(transition.createRelease(body));
    }

    @PostMapping("/releases/{id}/tests")
    public ReleaseView addTest(@PathVariable UUID id, @Valid @RequestBody AddTestRequest body) { return transition.addTest(id, body); }

    @PutMapping("/releases/{id}/tests/{testId}")
    public ReleaseView recordResult(@PathVariable UUID id, @PathVariable UUID testId, @Valid @RequestBody TestResultRequest body) {
        return transition.recordResult(id, testId, body);
    }

    @PostMapping("/releases/{id}/deploy")
    public ReleaseView deploy(@PathVariable UUID id) { return transition.deploy(id); }

    @PostMapping("/releases/{id}/rollback")
    public ReleaseView rollback(@PathVariable UUID id, @Valid @RequestBody RollbackRequest body) { return transition.rollback(id, body); }

    @GetMapping("/cmdb")
    public List<CiView> items() { return cmdb.items(); }

    @PostMapping("/cmdb")
    public ResponseEntity<CiView> create(@Valid @RequestBody SaveCiRequest body) { return ResponseEntity.status(201).body(cmdb.create(body)); }

    @PutMapping("/cmdb/{id}")
    public CiView update(@PathVariable UUID id, @Valid @RequestBody SaveCiRequest body) { return cmdb.update(id, body); }

    @PostMapping("/cmdb/{id}/relations")
    public CiView relate(@PathVariable UUID id, @Valid @RequestBody RelationRequest body) { return cmdb.relate(id, body); }

    @DeleteMapping("/cmdb/{id}/relations/{childId}")
    public CiView unrelate(@PathVariable UUID id, @PathVariable UUID childId) { return cmdb.unrelate(id, childId); }
}
