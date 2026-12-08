package pe.edu.unp.lanyan.design;

import java.util.List;
import java.util.UUID;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pe.edu.unp.lanyan.design.DesignService.*;

@RestController
@RequestMapping("/api/v1/design")
public class DesignController {
    private final DesignService design;
    public DesignController(DesignService design) { this.design = design; }

    @GetMapping("/suppliers")
    public List<SupplierView> suppliers() { return design.suppliers(); }

    @PostMapping("/suppliers")
    public ResponseEntity<SupplierView> createSupplier(@Valid @RequestBody SaveSupplierRequest body) {
        return ResponseEntity.status(201).body(design.createSupplier(body));
    }

    @PutMapping("/suppliers/{id}")
    public SupplierView updateSupplier(@PathVariable UUID id, @Valid @RequestBody SaveSupplierRequest body) { return design.updateSupplier(id, body); }

    @PostMapping("/suppliers/{id}/evaluations")
    public SupplierView evaluate(@PathVariable UUID id, @Valid @RequestBody EvaluateRequest body) { return design.evaluate(id, body); }

    @GetMapping("/capacity")
    public List<CapacityView> capacity() { return design.capacity(); }

    @PostMapping("/capacity")
    public ResponseEntity<CapacityView> createResource(@Valid @RequestBody CreateCapacityRequest body) {
        return ResponseEntity.status(201).body(design.createResource(body));
    }

    @PostMapping("/capacity/{id}/readings")
    public CapacityView record(@PathVariable UUID id, @Valid @RequestBody CapacityReadingRequest body) { return design.record(id, body); }

    @GetMapping("/continuity")
    public List<PlanView> plans() { return design.plans(); }

    @PostMapping("/continuity")
    public PlanView savePlan(@Valid @RequestBody SavePlanRequest body) { return design.savePlan(body); }

    @PostMapping("/continuity/{id}/tests")
    public PlanView recordTest(@PathVariable UUID id, @Valid @RequestBody ContinuityTestRequest body) { return design.recordTest(id, body); }
}
