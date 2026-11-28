package com.kitchenledger.repository;

import com.kitchenledger.domain.ShoppingItem;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ShoppingItemRepository extends JpaRepository<ShoppingItem, Long> {

    /** Still to buy first, then bought; each in the order the lines were added. */
    @Query("select i from ShoppingItem i where i.owner.id = :ownerId order by i.checked asc, i.sortOrder asc, i.id asc")
    List<ShoppingItem> findForOwner(@Param("ownerId") Long ownerId);

    List<ShoppingItem> findByOwnerIdAndNameKeyAndCheckedFalseOrderByIdAsc(Long ownerId, String nameKey);

    Optional<ShoppingItem> findByIdAndOwnerId(Long id, Long ownerId);

    @Query("select coalesce(max(i.sortOrder), -1) from ShoppingItem i where i.owner.id = :ownerId")
    int maxSortOrder(@Param("ownerId") Long ownerId);

    @Modifying
    @Query("delete from ShoppingItem i where i.owner.id = :ownerId and (:all = true or i.checked = true)")
    int clear(@Param("ownerId") Long ownerId, @Param("all") boolean all);
}
