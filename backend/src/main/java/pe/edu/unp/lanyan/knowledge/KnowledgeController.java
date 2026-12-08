package pe.edu.unp.lanyan.knowledge;

import java.util.List;
import java.util.UUID;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import pe.edu.unp.lanyan.identity.infrastructure.AccountPrincipal;
import pe.edu.unp.lanyan.knowledge.KnowledgeService.ArticleView;
import pe.edu.unp.lanyan.knowledge.KnowledgeService.SaveArticleRequest;

@RestController
@RequestMapping("/api/v1/knowledge/articles")
public class KnowledgeController {
    public record VoteRequest(boolean helpful) { }

    private final KnowledgeService knowledge;
    public KnowledgeController(KnowledgeService knowledge) { this.knowledge = knowledge; }

    @GetMapping
    public List<ArticleView> list(@AuthenticationPrincipal AccountPrincipal me) { return knowledge.list(me.getId()); }

    @GetMapping("/{id}")
    public ArticleView read(@PathVariable UUID id, @AuthenticationPrincipal AccountPrincipal me) { return knowledge.read(id, me.getId()); }

    @PostMapping
    public ResponseEntity<ArticleView> create(@Valid @RequestBody SaveArticleRequest body, @AuthenticationPrincipal AccountPrincipal me) {
        return ResponseEntity.status(201).body(knowledge.create(body, me.getId()));
    }

    @PostMapping("/from-problem/{problemId}")
    public ResponseEntity<ArticleView> fromProblem(@PathVariable UUID problemId, @AuthenticationPrincipal AccountPrincipal me) {
        return ResponseEntity.status(201).body(knowledge.fromProblem(problemId, me.getId()));
    }

    @PutMapping("/{id}")
    public ArticleView update(@PathVariable UUID id, @Valid @RequestBody SaveArticleRequest body, @AuthenticationPrincipal AccountPrincipal me) {
        return knowledge.update(id, body, me.getId());
    }

    @PostMapping("/{id}/publish")
    public ArticleView publish(@PathVariable UUID id, @AuthenticationPrincipal AccountPrincipal me) { return knowledge.publish(id, me.getId()); }

    @PostMapping("/{id}/retire")
    public ArticleView retire(@PathVariable UUID id, @AuthenticationPrincipal AccountPrincipal me) { return knowledge.retire(id, me.getId()); }

    @PostMapping("/{id}/vote")
    public ArticleView vote(@PathVariable UUID id, @RequestBody VoteRequest body, @AuthenticationPrincipal AccountPrincipal me) {
        return knowledge.vote(id, me.getId(), body.helpful());
    }
}
